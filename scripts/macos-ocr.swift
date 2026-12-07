import AppKit
import Vision

// Screen text recognition for macOS (Select Copy). Reads {"image": base64 PNG, "language"?} on stdin
// and prints the same shape as the Windows recognizer: width, height, lines with word boxes in
// image pixels (origin top left), the language used and the languages available.
func reply(_ object: [String: Any]) -> Never {
    FileHandle.standardOutput.write((try? JSONSerialization.data(withJSONObject: object)) ?? Data("{}".utf8))
    exit(0)
}

let input = FileHandle.standardInput.readDataToEndOfFile()
guard let request = (try? JSONSerialization.jsonObject(with: input)) as? [String: Any],
      let encoded = request["image"] as? String,
      let bytes = Data(base64Encoded: encoded),
      let picture = NSBitmapImageRep(data: bytes)?.cgImage else {
    reply(["error": "Invalid screen image"])
}
let width = Double(picture.width), height = Double(picture.height)
let recognizer = VNRecognizeTextRequest()
recognizer.recognitionLevel = .accurate
recognizer.usesLanguageCorrection = true
if let language = request["language"] as? String, !language.isEmpty {
    recognizer.recognitionLanguages = [language]
} else if #available(macOS 13, *) {
    recognizer.automaticallyDetectsLanguage = true
}
do {
    try VNImageRequestHandler(cgImage: picture).perform([recognizer])
} catch {
    reply(["error": "macOS text recognition failed: \(error.localizedDescription)"])
}

var lines: [[String: Any]] = []
for observation in recognizer.results ?? [] {
    guard let candidate = observation.topCandidates(1).first else { continue }
    let text = candidate.string
    var words: [[String: Any]] = []
    text.enumerateSubstrings(in: text.startIndex..., options: .byWords) { word, range, _, _ in
        guard let word, let box = (try? candidate.boundingBox(for: range))?.boundingBox else { return }
        // Vision boxes are normalized with the origin at the bottom left.
        words.append(["text": word, "x": box.minX * width, "y": (1 - box.maxY) * height,
                      "width": box.width * width, "height": box.height * height])
    }
    lines.append(["text": text, "words": words])
}
let available = (try? recognizer.supportedRecognitionLanguages()) ?? []
reply([
    "width": Int(width), "height": Int(height), "lines": lines,
    "language": (recognizer.recognitionLanguages.first ?? "").replacingOccurrences(of: "_", with: "-"),
    "languages": available.map { ["id": $0, "name": Locale.current.localizedString(forIdentifier: $0) ?? $0] },
])
