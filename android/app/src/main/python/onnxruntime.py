"""Stands in for the real onnxruntime package on the phone: the same few calls that AI Assist's code
makes, answered by the app's own copy (core/Models.java). `host` is set by phone_assist."""

from pathlib import Path
from types import SimpleNamespace

import numpy as np

host = None
TYPES = {"FLOAT": np.float32, "INT64": np.int64}


class SessionOptions:
    intra_op_num_threads = inter_op_num_threads = 1

    def add_session_config_entry(self, key, value):
        pass                    # Models.java sets what matters


class _Input:
    def __init__(self, line):
        self.name, kind, shape = line.split(" ")
        self.type = TYPES.get(kind)
        self.shape = [int(n) for n in shape.split(",") if n]


def _notes(path):
    """What is written into a model's file besides the model (field 14 of its protobuf). Read here and not
    through Java, whose way of passing text on breaks some letters."""
    data, out = memoryview(Path(path).read_bytes()), {}

    def number(data, at):
        value = shift = 0
        while True:
            value |= (data[at] & 127) << shift
            shift, at = shift + 7, at + 1
            if data[at - 1] < 128:
                return value, at

    def fields(data):
        at = 0
        while at < len(data):
            tag, at = number(data, at)
            if tag & 7 == 2:
                size, at = number(data, at)
                yield tag >> 3, data[at:at + size]
                at += size
            elif tag & 7 == 0:
                _, at = number(data, at)
            else:
                at += 8 if tag & 7 == 1 else 4

    for field, part in fields(data):
        if field == 14:
            pair = {f: bytes(v).decode("utf-8") for f, v in fields(part)}
            out[pair.get(1, "")] = pair.get(2, "")
    return out


class InferenceSession:
    def __init__(self, path, options=None, providers=None):
        self._path = path
        self._model = host.open(str(path), options.intra_op_num_threads if options else 1)
        self._inputs = [_Input(line) for line in str(self._model.inputs()).split("\n")]

    def get_inputs(self):
        return self._inputs

    def get_modelmeta(self):
        return SimpleNamespace(custom_metadata_map=_notes(self._path))

    def run(self, names, feed):
        ask = self._model.run()
        for name, value in feed.items():
            value = np.ascontiguousarray(value)
            ask.put(name, value.tobytes(), value.dtype.name, ",".join(map(str, value.shape)))
        return [np.frombuffer(bytes(ask.data(i)), str(ask.type(i))).reshape([int(n) for n in str(ask.shape(i)).split(",") if n])
                for i in range(ask.ask())]

    def close(self):
        self._model.close()
