// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "MadrastyCore", platforms: [.macOS(.v12), .iOS(.v18)], products: [.library(name: "MadrastyCore", targets: ["MadrastyCore"])], targets: [.target(name: "MadrastyCore"), .testTarget(name: "MadrastyCoreTests", dependencies: ["MadrastyCore"])], swiftLanguageModes: [.v5])
