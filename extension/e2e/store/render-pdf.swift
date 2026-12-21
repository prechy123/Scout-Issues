// Renders each page of a PDF to page<N>.png (macOS only, used for store screenshots).
// usage: swift render-pdf.swift file.pdf outDir
import AppKit
import PDFKit

let url = URL(fileURLWithPath: CommandLine.arguments[1])
let out = CommandLine.arguments[2]
let doc = PDFDocument(url: url)!
for i in 0..<doc.pageCount {
  let page = doc.page(at: i)!
  let img = page.thumbnail(of: NSSize(width: 1190, height: 1684), for: .mediaBox)
  let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/page\(i + 1).png"))
}
