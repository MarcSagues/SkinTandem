import UIKit
import WebKit

/// SkinTandem's web app in a native shell: sign-in with the address in view, links to Steam in Steam or Safari,
/// pull to refresh, an offline page and files through the share sheet.
/// It never injects scripts and never reads what is typed on Steam's pages.
final class WebViewController: UIViewController {
    private let home: URL
    private let addressBar = AddressBar()
    private let progress = UIProgressView(progressViewStyle: .bar)
    private lazy var offline = OfflineView { [weak self] in self?.retry() }
    private var observers: [NSKeyValueObservation] = []
    private var barHeight: NSLayoutConstraint!
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var lightContent = true
    private var entering = false
    private lazy var enter: UIButton = {
        var style = UIButton.Configuration.filled()
        style.baseBackgroundColor = UIColor(red: 1, green: 0.616, blue: 0.039, alpha: 1)
        style.baseForegroundColor = .black
        style.title = String(localized: "Enter with my link")
        style.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 22, bottom: 14, trailing: 22)
        let button = UIButton(configuration: style, primaryAction: UIAction { [weak self] _ in self?.enterFromClipboard() })
        button.accessibilityIdentifier = "enter"
        button.isHidden = true
        return button
    }()

    private lazy var web: WKWebView = {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // Keeps the session between launches.
        config.allowsInlineMediaPlayback = true
        config.userContentController.addScriptMessageHandler(Notices.shared, contentWorld: .page, name: "notices")
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1"
        config.applicationNameForUserAgent = "Version/18.0 Mobile/15E148 Safari/604.1 SkinTandemApp/\(version)"
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        view.scrollView.contentInsetAdjustmentBehavior = .never // The page handles the bottom safe area itself.
        view.isOpaque = false
        view.backgroundColor = UIColor(named: "Launch")
        view.accessibilityIdentifier = "web"
        return view
    }()

    init(home: URL) { self.home = home; super.init(nibName: nil, bundle: nil) }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError("Not used") }

    override var preferredStatusBarStyle: UIStatusBarStyle { lightContent ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Launch")
        offline.isHidden = true
        for child in [addressBar, web, progress, enter, offline] {
            child.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(child)
        }
        barHeight = addressBar.heightAnchor.constraint(equalToConstant: 0)
        NSLayoutConstraint.activate([
            addressBar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            addressBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            addressBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            barHeight,
            web.topAnchor.constraint(equalTo: addressBar.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            progress.topAnchor.constraint(equalTo: web.topAnchor),
            progress.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progress.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            enter.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            enter.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -20),
            offline.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            offline.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            offline.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            offline.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        progress.trackTintColor = .clear
        progress.progressTintColor = UIColor(red: 1, green: 0.616, blue: 0.039, alpha: 1)

        let pull = UIRefreshControl()
        pull.tintColor = .gray
        pull.addTarget(self, action: #selector(refresh(_:)), for: .valueChanged)
        web.scrollView.refreshControl = pull

        addressBar.onClose = { [weak self] in self?.goHome() }
        observers = [
            web.observe(\.estimatedProgress) { [weak self] web, _ in
                self?.progress.isHidden = web.estimatedProgress >= 1
                self?.progress.setProgress(Float(web.estimatedProgress), animated: web.estimatedProgress > 0.1)
            },
            web.observe(\.url) { [weak self] web, _ in self?.showAddress(web.url) },
            // The strip behind the clock follows the theme chosen in the app.
            web.observe(\.themeColor) { [weak self] web, _ in self?.paint(web.themeColor) },
        ]
        goHome()
        // Last, so a tapped notice that started the app wins over the first page.
        Notices.shared.open = { [weak self] path in self?.web.load(URLRequest(url: Site.home.appendingPathComponent(path))) }
    }

    private func goHome() { web.load(URLRequest(url: home)) }

    // S26-AE: the way in while the site is closed. The button only exists then (the server says so with X-Site: closed).
    private func siteIsClosed(_ closed: Bool) {
        enter.isHidden = !closed
        if closed && entering { askForLink(message: String(localized: "That link does not work. Copy the last one and try again.")) }
        entering = false
        #if DEBUG
        if closed, let text = ProcessInfo.processInfo.environment["SKINTANDEM_ENTRY"], !triedEntry { triedEntry = true; _ = open(text) }
        #endif
    }
    #if DEBUG
    private var triedEntry = false
    #endif

    private func open(_ text: String?) -> Bool {
        guard let url = Site.entry(text) else { return false }
        entering = true
        // Next turn: this can be called while the countdown is still loading.
        DispatchQueue.main.async { self.web.load(URLRequest(url: url)) }
        return true
    }

    /// Copied the link? One tap is enough. Read only when the button is pressed; iOS asks for permission.
    private func enterFromClipboard() {
        if UIPasteboard.general.hasStrings || UIPasteboard.general.hasURLs, open(UIPasteboard.general.string ?? UIPasteboard.general.url?.absoluteString) { return }
        askForLink(message: String(localized: "Paste the private link you were given."))
    }

    private func askForLink(message: String) {
        let alert = UIAlertController(title: String(localized: "Enter with my link"), message: message, preferredStyle: .alert)
        alert.addTextField { $0.placeholder = "https://…/entrar/…"; $0.autocapitalizationType = .none; $0.autocorrectionType = .no; $0.keyboardType = .URL }
        alert.addAction(UIAlertAction(title: String(localized: "Cancel"), style: .cancel))
        alert.addAction(UIAlertAction(title: String(localized: "Enter"), style: .default) { [weak self, weak alert] _ in
            guard let self, !self.open(alert?.textFields?.first?.text) else { return }
            self.askForLink(message: String(localized: "That link does not work. Copy the last one and try again."))
        })
        present(alert, animated: true)
    }

    private func retry() {
        offline.isHidden = true
        if let url = web.url, Site.isHome(url) { web.reload() } else { goHome() }
    }

    @objc private func refresh(_ control: UIRefreshControl) {
        web.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { control.endRefreshing() }
    }

    /// On any page that is not SkinTandem, its real address stays in view so nobody types a password in the wrong place.
    private func showAddress(_ url: URL?) {
        let foreign = url.map { !Site.isHome($0) && $0.scheme != "about" } ?? false
        addressBar.show(url)
        addressBar.isHidden = !foreign
        barHeight.constant = foreign ? 48 : 0
        web.scrollView.refreshControl?.isEnabled = !foreign
    }

    private func paint(_ color: UIColor?) {
        guard let color, let url = web.url, Site.isHome(url) else { return }
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0
        color.getRed(&red, green: &green, blue: &blue, alpha: nil)
        lightContent = 0.299 * red + 0.587 * green + 0.114 * blue < 0.5
        view.backgroundColor = color
        web.backgroundColor = color
        setNeedsStatusBarAppearanceUpdate()
    }

    private func openOutside(_ url: URL) {
        // Steam links open the Steam app when it is installed, Safari otherwise.
        guard ["https", "http", "mailto"].contains(url.scheme ?? "") else { return }
        UIApplication.shared.open(url)
    }

    private func share(_ file: URL) {
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 80, width: 1, height: 1)
        present(sheet, animated: true)
    }
}

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        // Subframes and in-page schemes are governed by the site's own security policy.
        if action.targetFrame?.isMainFrame == false || ["about", "blob"].contains(url.scheme ?? "") { return decisionHandler(.allow) }
        if Site.isHome(url) || Site.isSteamSignIn(url) { return decisionHandler(.allow) }
        openOutside(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if response.isForMainFrame, let page = response.response as? HTTPURLResponse, let url = page.url {
            siteIsClosed(Site.isHome(url) && page.value(forHTTPHeaderField: "X-Site") == "closed")
        }
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { offline.isHidden = true }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }

    /// iOS may stop the page's process while the app is in the background: load it again instead of a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    private func failed(_ error: Error) {
        let code = (error as NSError).code
        // A cancelled load, or one that became a download or an outside link, is not a failure.
        if code == NSURLErrorCancelled || (error as NSError).domain == "WebKitErrorDomain" { return }
        offline.isHidden = false
    }
}

extension WebViewController: WKUIDelegate {
    /// target="_blank": Steam's trade window, a trader's Steam profile. Never a second page inside the app.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { Site.isHome(url) ? _ = webView.load(action.request) : openOutside(url) }
        return nil
    }
}

extension WebViewController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(suggestedFilename)
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let file = downloads.removeValue(forKey: ObjectIdentifier(download)) { share(file) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
    }
}
