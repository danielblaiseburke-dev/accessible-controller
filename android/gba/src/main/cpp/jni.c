// Connects play.c to the phone: a game thread, the screen (ANativeWindow) and the sound (AAudio).
#include "play.h"

#include <aaudio/AAudio.h>
#include <android/log.h>
#include <android/native_window_jni.h>
#include <jni.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define SCALE 4                         // each game dot becomes 4 x 4, so the phone's own stretch stays crisp
#define RING (PLAY_RATE / 5)            // sound waiting to be played, in stereo frames

struct Game {
	struct Play* play;
	pthread_t thread;
	pthread_mutex_t lock;               // the game itself: one frame, or one save, at a time
	pthread_mutex_t windowLock;
	ANativeWindow* window;
	AAudioStream* audio;
	atomic_uint keys;
	atomic_bool running, paused;
	atomic_uint frames;
	int16_t ring[RING * 2];
	atomic_size_t head, tail;           // written by the game thread / read by the sound thread
	atomic_int volume;                  // 0..100
};

static int64_t nowNs(void) {
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec * 1000000000LL + t.tv_nsec;
}

static aaudio_data_callback_result_t onSound(AAudioStream* s, void* user, void* out, int32_t n) {
	(void) s;
	struct Game* g = user;
	int16_t* o = out;
	size_t head = atomic_load_explicit(&g->head, memory_order_acquire), tail = atomic_load(&g->tail);
	int vol = atomic_load(&g->volume);
	for (int32_t i = 0; i < n; ++i) {
		if (tail == head) {
			o[2 * i] = o[2 * i + 1] = 0;
			continue;
		}
		o[2 * i] = (int16_t) (g->ring[2 * tail] * vol / 100);
		o[2 * i + 1] = (int16_t) (g->ring[2 * tail + 1] * vol / 100);
		tail = (tail + 1) % RING;
	}
	atomic_store_explicit(&g->tail, tail, memory_order_release);
	return AAUDIO_CALLBACK_RESULT_CONTINUE;
}

static void openSound(struct Game* g) {
	AAudioStreamBuilder* b;
	if (AAudio_createStreamBuilder(&b) != AAUDIO_OK) return;
	AAudioStreamBuilder_setFormat(b, AAUDIO_FORMAT_PCM_I16);
	AAudioStreamBuilder_setChannelCount(b, 2);
	AAudioStreamBuilder_setSampleRate(b, PLAY_RATE);
	AAudioStreamBuilder_setPerformanceMode(b, AAUDIO_PERFORMANCE_MODE_LOW_LATENCY);
	AAudioStreamBuilder_setUsage(b, AAUDIO_USAGE_GAME);
	AAudioStreamBuilder_setDataCallback(b, onSound, g);
	if (AAudioStreamBuilder_openStream(b, &g->audio) == AAUDIO_OK) {
		AAudioStream_requestStart(g->audio);
	} else {
		g->audio = NULL;
	}
	AAudioStreamBuilder_delete(b);
}

static void closeSound(struct Game* g) {
	if (!g->audio) return;
	AAudioStream_requestStop(g->audio);
	AAudioStream_close(g->audio);
	g->audio = NULL;
}

static void queueSound(struct Game* g) {
	int16_t s[2 * 2048];
	size_t n = playSound(g->play, s, 2048);
	size_t head = atomic_load(&g->head), tail = atomic_load_explicit(&g->tail, memory_order_acquire);
	size_t waiting = (head + RING - tail) % RING;
	if (waiting > PLAY_RATE / 12) return;       // over 80 ms behind: skip a little rather than lag
	for (size_t i = 0; i < n && (head + 1) % RING != tail; ++i) {
		g->ring[2 * head] = s[2 * i];
		g->ring[2 * head + 1] = s[2 * i + 1];
		head = (head + 1) % RING;
	}
	atomic_store_explicit(&g->head, head, memory_order_release);
}

static void draw(struct Game* g) {
	pthread_mutex_lock(&g->windowLock);
	ANativeWindow_Buffer buf;
	if (g->window && ANativeWindow_lock(g->window, &buf, NULL) == 0) {
		const uint32_t* pic = playPicture(g->play);
		uint32_t* out = buf.bits;
		for (int y = 0; y < PLAY_H && y * SCALE < buf.height; ++y) {
			uint32_t* row = out + (size_t) y * SCALE * buf.stride;
			for (int x = 0; x < PLAY_W && (x + 1) * SCALE <= buf.width; ++x) {
				for (int k = 0; k < SCALE; ++k) row[x * SCALE + k] = pic[y * PLAY_W + x];
			}
			for (int k = 1; k < SCALE && y * SCALE + k < buf.height; ++k) {
				memcpy(row + (size_t) k * buf.stride, row, (size_t) buf.width * 4);
			}
		}
		ANativeWindow_unlockAndPost(g->window);
	}
	pthread_mutex_unlock(&g->windowLock);
}

static void* run(void* arg) {
	struct Game* g = arg;
	int64_t step = (int64_t) (1e9 / playFps(g->play));
	int64_t next = nowNs();
	openSound(g);
	while (atomic_load(&g->running)) {
		if (atomic_load(&g->paused)) {
			struct timespec t = { 0, 10000000 };
			nanosleep(&t, NULL);
			next = nowNs();
			continue;
		}
		if (g->audio && AAudioStream_getState(g->audio) == AAUDIO_STREAM_STATE_DISCONNECTED) {
			closeSound(g);              // headphones went in or out
			openSound(g);
		}
		pthread_mutex_lock(&g->lock);
		playFrame(g->play, atomic_load(&g->keys));
		queueSound(g);
		pthread_mutex_unlock(&g->lock);
		draw(g);
		atomic_fetch_add(&g->frames, 1);
		next += step;
		int64_t wait = next - nowNs();
		if (wait < -100000000LL) next = nowNs();            // fell far behind (a call came in): don't rush to catch up
		if (wait > 0) {
			struct timespec t = { wait / 1000000000LL, wait % 1000000000LL };
			nanosleep(&t, NULL);
		}
	}
	closeSound(g);
	return NULL;
}

#define F(ret, name) JNIEXPORT ret JNICALL Java_app_everplay_gba_GbaGame_##name
#define G ((struct Game*) (intptr_t) h)

F(jlong, nOpen)(JNIEnv* env, jclass c, jstring rom, jstring save) {
	(void) c;
	const char* r = (*env)->GetStringUTFChars(env, rom, NULL);
	const char* s = (*env)->GetStringUTFChars(env, save, NULL);
	struct Play* p = playOpen(r, s);
	(*env)->ReleaseStringUTFChars(env, rom, r);
	(*env)->ReleaseStringUTFChars(env, save, s);
	if (!p) return 0;
	struct Game* g = calloc(1, sizeof(*g));
	g->play = p;
	pthread_mutex_init(&g->lock, NULL);
	pthread_mutex_init(&g->windowLock, NULL);
	atomic_store(&g->running, true);
	atomic_store(&g->paused, true);
	atomic_store(&g->volume, 100);
	pthread_create(&g->thread, NULL, run, g);
	return (jlong) (intptr_t) g;
}

F(void, nClose)(JNIEnv* env, jclass c, jlong h) {
	(void) env; (void) c;
	atomic_store(&G->running, false);
	pthread_join(G->thread, NULL);
	playClose(G->play);
	if (G->window) ANativeWindow_release(G->window);
	free(G);
}

F(void, nSurface)(JNIEnv* env, jclass c, jlong h, jobject surface) {
	(void) c;
	pthread_mutex_lock(&G->windowLock);
	if (G->window) ANativeWindow_release(G->window);
	G->window = surface ? ANativeWindow_fromSurface(env, surface) : NULL;
	if (G->window) ANativeWindow_setBuffersGeometry(G->window, PLAY_W * SCALE, PLAY_H * SCALE, WINDOW_FORMAT_RGBX_8888);
	pthread_mutex_unlock(&G->windowLock);
}

F(void, nKeys)(JNIEnv* env, jclass c, jlong h, jint keys) { (void) env; (void) c; atomic_store(&G->keys, (unsigned) keys); }
F(void, nPause)(JNIEnv* env, jclass c, jlong h, jboolean on) { (void) env; (void) c; atomic_store(&G->paused, on); }
F(void, nVolume)(JNIEnv* env, jclass c, jlong h, jint v) { (void) env; (void) c; atomic_store(&G->volume, v); }
F(jint, nFrames)(JNIEnv* env, jclass c, jlong h) { (void) env; (void) c; return (jint) atomic_load(&G->frames); }

F(jboolean, nState)(JNIEnv* env, jclass c, jlong h, jstring path, jboolean save) {
	(void) c;
	const char* p = (*env)->GetStringUTFChars(env, path, NULL);
	pthread_mutex_lock(&G->lock);
	bool ok = save ? playSaveState(G->play, p) : playLoadState(G->play, p);
	pthread_mutex_unlock(&G->lock);
	(*env)->ReleaseStringUTFChars(env, path, p);
	return ok;
}

F(void, nRead)(JNIEnv* env, jclass c, jlong h, jintArray at, jintArray size, jintArray out) {
	(void) c;
	jint a[32], s[32], v[32];
	jsize n = (*env)->GetArrayLength(env, at);
	if (n > 32 || (*env)->GetArrayLength(env, size) != n || (*env)->GetArrayLength(env, out) != n) return;
	(*env)->GetIntArrayRegion(env, at, 0, n, a);
	(*env)->GetIntArrayRegion(env, size, 0, n, s);
	pthread_mutex_lock(&G->lock);
	for (jsize i = 0; i < n; ++i) v[i] = (jint) playRead(G->play, (uint32_t) a[i], s[i]);
	pthread_mutex_unlock(&G->lock);
	(*env)->SetIntArrayRegion(env, out, 0, n, v);
}

F(jint, nKeysRead)(JNIEnv* env, jclass c, jlong h) {
	(void) env; (void) c;
	pthread_mutex_lock(&G->lock);
	uint32_t k = playKeysRead(G->play);
	pthread_mutex_unlock(&G->lock);
	return (jint) k;
}

// The game's picture as it is, for AI Assist later: 240 x 160, one int a dot.
F(void, nPicture)(JNIEnv* env, jclass c, jlong h, jintArray out) {
	(void) c;
	pthread_mutex_lock(&G->lock);
	(*env)->SetIntArrayRegion(env, out, 0, PLAY_W * PLAY_H, (const jint*) playPicture(G->play));
	pthread_mutex_unlock(&G->lock);
}
