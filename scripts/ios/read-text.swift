// Prints the text visible in a screenshot: swift read-text.swift shot.png
import AppKit
import Vision
guard CommandLine.arguments.count == 2, let image = NSImage(contentsOfFile: CommandLine.arguments[1]),
      let picture = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fatalError("Usage: read-text.swift <image>") }
let request = VNRecognizeTextRequest()
request.recognitionLanguages = ["es-ES", "en-US"]
request.recognitionLevel = .accurate
try VNImageRequestHandler(cgImage: picture).perform([request])
for line in request.results ?? [] {
    let box = line.boundingBox
    print(String(format: "%3.0f%% ", (1 - box.maxY) * 100) + (line.topCandidates(1).first?.string ?? ""))
}
