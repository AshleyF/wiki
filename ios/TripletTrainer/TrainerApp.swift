import AVFoundation
import UIKit
import WebKit

@main
final class TrainerApp: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Trainer audio is intentional playback, even when the ringer is silent.
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback)
        } catch {
            NSLog("TripletTrainer audio session: %@", error.localizedDescription)
        }
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: nil, sessionRole: session.role)
        config.delegateClass = TrainerScene.self
        return config
    }
}

final class TrainerScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = TrainerController()
        self.window = window
        window.makeKeyAndVisible()
    }

    func sceneWillResignActive(_ scene: UIScene) {
        UIApplication.shared.isIdleTimerDisabled = false
    }
}

final class TrainerController: UIViewController, WKNavigationDelegate {
    private static let entryPath = "projects/triplet-vocabulary-trainer/index.html"
    private let bridge = TrainerBridge()
    #if DEBUG
    private let smokeTest = ProcessInfo.processInfo.arguments.contains("--trainer-smoke-test")
    #endif

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("TrainerWeb", isDirectory: true),
              FileManager.default.isReadableFile(atPath: root.appendingPathComponent(Self.entryPath).path),
              let bridgeURL = Bundle.main.url(forResource: "trainer-bridge", withExtension: "js"),
              let source = try? String(contentsOf: bridgeURL, encoding: .utf8) else {
            showError("Trainer resources are missing. Rebuild the app in Xcode.")
            return
        }
        let config = WKWebViewConfiguration()
        #if DEBUG
        if smokeTest { config.mediaTypesRequiringUserActionForPlayback = [] }
        #endif
        config.setURLSchemeHandler(TrainerAssets(root: root), forURLScheme: "trainer")
        config.userContentController.add(bridge, name: "trainer")
        config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        bridge.web = web
        web.navigationDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor)
        ])
        web.load(URLRequest(url: URL(string: "trainer://practice/\(Self.entryPath)")!))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        decisionHandler(url?.scheme == "trainer" && url?.host == "practice" ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let failure = error as NSError
        let detail = failure.userInfo[NSLocalizedFailureReasonErrorKey] as? String ?? error.localizedDescription
        showError("Couldn't open the trainer: \(detail)")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        UIApplication.shared.isIdleTimerDisabled = false
        webView.reload()
    }

    #if DEBUG
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard smokeTest else { return }
        webView.callAsyncJavaScript("""
            const delay = () => new Promise(resolve => setTimeout(resolve, 100));
            const play = document.querySelector('#play');
            const sound = document.querySelector('#sound');
            if (navigator.audioSession?.type !== 'playback') throw Error('WebKit audio session was not configured for playback');
            for (let n = 0; n < 50 && sound.disabled; n++) await delay();
            if (sound.disabled || !document.querySelector('.notation svg')) throw Error('Trainer assets did not initialize');
            const { DrumSampleLibrary } = await import('../rhythm-explorer/drum-sample-kit.js');
            const { DRUM_SAMPLE_CATALOG_URL } = await import('../shared/drum-sample-catalog.js');
            const library = new DrumSampleLibrary(DRUM_SAMPLE_CATALOG_URL);
            const context = new OfflineAudioContext(1, 48000, 48000);
            const kit = await library.getKit({ kitId: sound.value });
            await kit.prepare(context, [64]);
            if (!kit.schedule(context, { velocity: 64, time: 0.1 })) throw Error('Could not schedule a decoded sample');
            const buffer = await context.startRendering();
            if (!buffer.getChannelData(0).some(sample => Math.abs(sample) > 0.001)) throw Error('Decoded output is silent');
            play.click();
            for (let n = 0; n < 100 && document.querySelector('#session-time').textContent === '0:00'; n++) await delay();
            if (document.querySelector('#session-time').textContent === '0:00') throw Error('Playback timer did not advance');
            play.click();
            return 'PASS: WebKit playback audio session, notation, offline AAC decode, and playback transport';
            """, arguments: [:], in: nil, in: .page) { result in
            NSLog("TripletTrainer smoke: %@", String(describing: result))
        }
    }
    #endif

    private func showError(_ message: String) {
        let label = UILabel()
        label.text = message
        label.numberOfLines = 0
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            label.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            label.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor)
        ])
    }
}

final class TrainerAssets: NSObject, WKURLSchemeHandler {
    private let root: URL
    private let mime = ["html": "text/html", "js": "text/javascript", "css": "text/css",
                        "json": "application/json", "m4a": "audio/mp4"]

    init(root: URL) { self.root = root.standardizedFileURL }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "practice",
              ["GET", "HEAD"].contains(task.request.httpMethod ?? "GET") else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let file = root.appendingPathComponent(String(url.path.dropFirst())).standardizedFileURL
        // Foundation may preserve a trailing slash for a directory URL.
        // Compare normalized components so both bundle layouts resolve the same way.
        let rootComponents = root.pathComponents
        guard file.pathComponents.count > rootComponents.count,
              file.pathComponents.starts(with: rootComponents), let type = mime[file.pathExtension],
              let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            task.didFailWithError(URLError(.fileDoesNotExist, userInfo: [
                NSLocalizedFailureReasonErrorKey: "Bundled file unavailable: \(url.path)"
            ]))
            return
        }
        let headers = ["Content-Type": type, "Content-Length": String(data.count),
                       "Access-Control-Allow-Origin": "*"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        if task.request.httpMethod != "HEAD" { task.didReceive(data) }
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
