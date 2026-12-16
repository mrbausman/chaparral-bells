// Usage: swift pdfmap.swift <in.pdf> <out.png> <widthPx> <words.json>
import Foundation
import PDFKit
import AppKit

let a = CommandLine.arguments
let doc = PDFDocument(url: URL(fileURLWithPath: a[1]))!
let page = doc.page(at: 0)!
let box = page.bounds(for: .mediaBox)
let W = Double(a[3])!
let scale = W / box.width
let H = Int((box.height * scale).rounded())

// Render
let cs = CGColorSpaceCreateDeviceRGB()
let ctx = CGContext(data: nil, width: Int(W), height: H, bitsPerComponent: 8, bytesPerRow: 0,
                    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
ctx.fill(CGRect(x: 0, y: 0, width: W, height: Double(H)))
ctx.interpolationQuality = .high
ctx.scaleBy(x: scale, y: scale)
ctx.translateBy(x: -box.origin.x, y: -box.origin.y)
page.draw(with: .mediaBox, to: ctx)
let img = ctx.makeImage()!
let rep = NSBitmapImageRep(cgImage: img)
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2]))

// Words with normalized boxes (0..1, origin top-left)
let s = (page.string ?? "") as NSString
var out: [[String: Any]] = []
let rx = try! NSRegularExpression(pattern: "\\S+")
for m in rx.matches(in: s as String, range: NSRange(location: 0, length: s.length)) {
    guard let sel = page.selection(for: m.range) else { continue }
    let b = sel.bounds(for: page)
    out.append(["t": s.substring(with: m.range),
                "x": (b.minX - box.minX) / box.width,
                "y": 1 - (b.maxY - box.minY) / box.height,
                "w": b.width / box.width,
                "h": b.height / box.height])
}
let data = try! JSONSerialization.data(withJSONObject: out, options: [])
try! data.write(to: URL(fileURLWithPath: a[4]))
print("rendered \(Int(W))x\(H), words: \(out.count)")
