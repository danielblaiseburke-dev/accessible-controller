package app.everplay.core;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OnnxValue;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.TensorInfo;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Runs AI Assist's models for its Python code (python/onnxruntime.py is the other half). Only texts,
 * numbers and byte arrays cross over: numbers in the phone's own byte order, shapes as "1,3,160,240".
 */
public final class Models {
    public static final class Model implements AutoCloseable {
        private final OrtSession session;

        private Model(OrtSession s) { session = s; }

        /** "name type shape" of each input, one a line. */
        public String inputs() throws OrtException {
            List<String> out = new ArrayList<>();
            for (var e : session.getInputInfo().entrySet()) {
                TensorInfo t = (TensorInfo) e.getValue().getInfo();
                out.add(e.getKey() + " " + t.type + " " + dims(t.getShape()));
            }
            return String.join("\n", out);
        }

        public Run run() { return new Run(session); }

        @Override public void close() throws OrtException { session.close(); }
    }

    /** One question to a model: put() every input, ask(), then read the answers. */
    public static final class Run {
        private final OrtSession session;
        private final Map<String, OnnxTensor> in = new LinkedHashMap<>();
        private final List<byte[]> data = new ArrayList<>();
        private final List<String> shapes = new ArrayList<>(), types = new ArrayList<>();

        private Run(OrtSession s) { session = s; }

        public void put(String name, byte[] bytes, String type, String shape) throws OrtException {
            ByteBuffer b = ByteBuffer.allocateDirect(bytes.length).order(ByteOrder.nativeOrder());
            b.put(bytes).flip();
            long[] dims = shape.isEmpty() ? new long[0] : java.util.Arrays.stream(shape.split(",")).mapToLong(Long::parseLong).toArray();
            OrtEnvironment env = OrtEnvironment.getEnvironment();
            in.put(name, switch (type) {
                case "float32" -> OnnxTensor.createTensor(env, b.asFloatBuffer(), dims);
                case "int64" -> OnnxTensor.createTensor(env, b.asLongBuffer(), dims);
                default -> throw new IllegalArgumentException(type);
            });
        }

        /** How many answers there are. */
        public int ask() throws OrtException {
            try (OrtSession.Result r = session.run(in)) {
                for (Map.Entry<String, OnnxValue> e : r) {
                    OnnxTensor t = (OnnxTensor) e.getValue();
                    ByteBuffer b;
                    switch (t.getInfo().type) {
                        case FLOAT -> { var f = t.getFloatBuffer(); b = room(f.remaining() * 4); b.asFloatBuffer().put(f); types.add("float32"); }
                        case INT64 -> { var l = t.getLongBuffer(); b = room(l.remaining() * 8); b.asLongBuffer().put(l); types.add("int64"); }
                        default -> throw new IllegalStateException(e.getKey() + " is " + t.getInfo().type);
                    }
                    data.add(b.array());
                    shapes.add(dims(t.getInfo().getShape()));
                }
            } finally {
                in.values().forEach(OnnxTensor::close);
                in.clear();
            }
            return data.size();
        }

        private static ByteBuffer room(int n) { return ByteBuffer.allocate(n).order(ByteOrder.nativeOrder()); }

        public byte[] data(int i) { return data.get(i); }
        public String type(int i) { return types.get(i); }
        public String shape(int i) { return shapes.get(i); }
    }

    private Models() { }

    private static String dims(long[] s) {
        StringBuilder b = new StringBuilder();
        for (long v : s) b.append(b.length() == 0 ? "" : ",").append(v);
        return b.toString();
    }

    public static Model open(String path, int threads) throws OrtException {
        try (OrtSession.SessionOptions o = new OrtSession.SessionOptions()) {
            o.setIntraOpNumThreads(threads);
            o.setInterOpNumThreads(1);
            o.addConfigEntry("session.intra_op.allow_spinning", "0");       // don't burn a core while waiting
            return new Model(OrtEnvironment.getEnvironment().createSession(path, o));
        }
    }
}
