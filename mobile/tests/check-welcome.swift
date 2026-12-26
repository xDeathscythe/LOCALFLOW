// The process can stay alive even if SecureStore fails before the first screen.
import Foundation
import Vision

let request = VNRecognizeTextRequest()
request.recognitionLanguages = ["en-US"]
let screenshot = URL(fileURLWithPath: CommandLine.arguments[1])
try VNImageRequestHandler(url: screenshot).perform([request])
let text = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
guard text.localizedCaseInsensitiveContains("Start without a computer") else {
    print("Waiting for the welcome screen")
    exit(1)
}
