// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "MadrastyCore", products: [.library(name: "MadrastyCore", targets: ["MadrastyCore"])], targets: [.target(name: "MadrastyCore"), .testTarget(name: "MadrastyCoreTests", dependencies: ["MadrastyCore"])], swiftLanguageModes: [.v5])
