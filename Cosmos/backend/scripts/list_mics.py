"""Lists microphones. Put the right number as MIC_DEVICE_INDEX in your settings if Cosmos uses the wrong mic."""
import sounddevice as sd

default_in = sd.default.device[0]
for i, d in enumerate(sd.query_devices()):
    if d["max_input_channels"] > 0:
        mark = "  <- default" if i == default_in else ""
        print(f"{i:3d}  {d['name']}{mark}")
