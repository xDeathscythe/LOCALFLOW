// A stand-in for an app in a call: it uses the microphone, whose sound it throws away, and plays a file.
import AVFoundation
import CoreAudio

let player = try! AVAudioPlayer(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
player.volume = Float(CommandLine.arguments[2])!
var device = AudioObjectID(0), size = UInt32(MemoryLayout<AudioObjectID>.size), procedure: AudioDeviceIOProcID?
var address = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultInputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: 0)
AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &device)
AudioDeviceCreateIOProcIDWithBlock(&procedure, device, nil) { _, _, _, _, _ in }
AudioDeviceStart(device, procedure)
player.play()
while player.isPlaying { RunLoop.main.run(until: Date().addingTimeInterval(0.1)) }
// Hanging up: the app stays open, but no longer uses the microphone.
AudioDeviceStop(device, procedure)
RunLoop.main.run(until: Date().addingTimeInterval(90))
