import UIKit
import UserNotifications
import WebKit

/// S26-AJ: notifications. SkinTandem's own page asks for them through `webkit.messageHandlers.notices`; no script is injected
/// and no other page can reach it. Apple only learns which kind of notice it is and which trade it opens.
final class Notices: NSObject, WKScriptMessageHandlerWithReply {
    static let shared = Notices()
    /// Set by the screen: opens a path of SkinTandem. A notice that starts the app waits here until there is a screen.
    var open: ((String) -> Void)? { didSet { if let path = pending { pending = nil; open?(path) } } }
    private var pending: String?
    private var waiting: [(String?) -> Void] = []

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let from = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, from.protocol == Site.home.scheme, from.host == Site.home.host,
              from.port == Site.home.port ?? 0, let ask = message.body as? String else { return replyHandler(nil, "Not allowed") }
        switch ask {
        case "state":
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                let state = settings.authorizationStatus == .denied ? "denied" : settings.authorizationStatus == .notDetermined ? "ask" : "allowed"
                DispatchQueue.main.async { replyHandler(state, nil) }
            }
        case "address": address { replyHandler($0 ?? NSNull(), nil) }
        case "settings":
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            replyHandler(true, nil)
        default: replyHandler(nil, "Not known")
        }
    }

    /// Asks the first time; later iOS answers by itself. Nil: not allowed, or Apple did not answer.
    private func address(_ done: @escaping (String?) -> Void) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
            DispatchQueue.main.async {
                guard granted else { return done(nil) }
                self.waiting.append(done)
                UIApplication.shared.registerForRemoteNotifications()
                DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.answer(nil) }
            }
        }
    }
    func answer(_ address: String?) {
        let all = waiting
        waiting = []
        all.forEach { $0(address) }
    }
    fileprivate func tapped(_ info: [AnyHashable: Any]) {
        var path = "/trades"
        if let trade = info["trade"] as? String, trade.range(of: "^[A-Za-z0-9_-]{1,100}$", options: .regularExpression) != nil { path += "/" + trade }
        else if let place = info["open"] as? String, ["looking-for", "market"].contains(place) { path = "/" + place }
        if let open { open(path) } else { pending = path }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        Notices.shared.answer(token.map { String(format: "%02x", $0) }.joined())
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) { Notices.shared.answer(nil) }
    /// Also with the app open: the trade may be another one.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list, .sound]) }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        Notices.shared.tapped(response.notification.request.content.userInfo)
        done()
    }
}
