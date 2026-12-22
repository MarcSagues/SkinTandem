import SwiftUI

@main
struct SkinTandemApp: App {
    var body: some Scene {
        WindowGroup { WebScreen(home: Site.home).ignoresSafeArea() }
    }
}

/// Where the app points to. The host comes from the build (Config/App.xcconfig or the TestFlight workflow).
enum Site {
    static let home: URL = {
        #if DEBUG
        // Local runs against the demo: SKINTANDEM_URL=http://localhost:3000
        if let text = ProcessInfo.processInfo.environment["SKINTANDEM_URL"], let url = URL(string: text) { return url }
        #endif
        let host = Bundle.main.object(forInfoDictionaryKey: "SkinTandemHost") as? String ?? ""
        return URL(string: "https://\(host)/") ?? URL(string: "https://skintandem.invalid/")!
    }()

    static func isHome(_ url: URL) -> Bool {
        url.scheme == home.scheme && url.host == home.host && url.port == home.port
    }

    /// The only pages of another site that may open inside the app: Steam's own sign-in, always with its address on screen.
    static func isSteamSignIn(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host else { return false }
        if host == "login.steampowered.com" { return true }
        return ["steamcommunity.com", "store.steampowered.com"].contains(host) && ["/openid/", "/login"].contains { url.path.hasPrefix($0) || url.path + "/" == $0 }
    }
}

struct WebScreen: UIViewControllerRepresentable {
    let home: URL
    func makeUIViewController(context: Context) -> WebViewController { WebViewController(home: home) }
    func updateUIViewController(_ controller: WebViewController, context: Context) {}
}
