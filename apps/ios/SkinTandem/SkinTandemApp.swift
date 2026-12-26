import SwiftUI

@main
struct SkinTandemApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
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

    /// S26-AE: before the launch the site shows a countdown. The private link (scripts/site.sh link), or just its code, lets a tester in.
    /// Only the code is taken: the app never opens an address that somebody pasted.
    static func entry(_ text: String?) -> URL? {
        guard let text = text?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
        let code = text.components(separatedBy: "/entrar/").last ?? ""
        guard text.contains("/entrar/") || !text.contains("/"),
              code.range(of: "^[A-Za-z0-9_-]{8,128}$", options: .regularExpression) != nil else { return nil }
        return home.appendingPathComponent("entrar").appendingPathComponent(code)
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
