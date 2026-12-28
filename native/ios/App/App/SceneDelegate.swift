import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = AppViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// The app's one screen: Capacitor's web view around the bundled web app.
///
/// Three things are added. One is the edge swipe for Back. Safari has it and so does
/// the web app on a home screen, and the app's layers (Settings and its
/// drills, the note sheets, the join shelf) are built to close on Back
/// (js/v3/router.js). A WKWebView leaves the gesture off unless asked.
///
/// Another keeps iOS off the page's top and bottom. iOS 27 lays a dark blur of its
/// own over what's under the clock (seen December 28, 2026), and the web app
/// already paints a strip there.
///
/// The last is the monthly tip: the door between Settings' `<tip-jar>` and
/// Apple (Shop/, taken from the kit his other apps share; native/README.md, "The
/// monthly tip"). Capacitor calls this before it loads the page, which is when
/// the door has to be in place, and Apple hands over unfinished sales once, to
/// whoever is already listening.
///
/// It lives in this file, not one of its own, so a change here never means a
/// hand edit to the Xcode project file.
class AppViewController: CAPBridgeViewController {
    private var tips: ShopDoor?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = true
        if #available(iOS 26, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            webView?.scrollView.bottomEdgeEffect.isHidden = true
        }
        guard let web = webView, let home = URL(string: "capacitor://localhost"), let door = ShopDoor(till: AppleTill(), home: home) else { return }
        tips = door
        let pages = web.configuration.userContentController
        door.dress(pages)
        pages.add(door, name: "kevinhg")
        door.start()
    }
}
