import UIKit
import WebKit
import Capacitor

/// The web view fills the screen and its page scrolls up under the status bar,
/// so the clock and battery sat on top of whatever card was passing. A plain
/// strip over that area keeps them readable. The strip takes the page's theme
/// colour (meta theme-color, which the site sets to the current theme's
/// background inside this app), and the status bar text flips to suit it.
class MainViewController: CAPBridgeViewController {
    private let cover = UIView()
    private var watch: NSKeyValueObservation?
    private var lightText = true

    override func viewDidLoad() {
        super.viewDidLoad()
        cover.backgroundColor = UIColor(red: 10 / 255, green: 10 / 255, blue: 10 / 255, alpha: 1)
        cover.isUserInteractionEnabled = false
        cover.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(cover)
        NSLayoutConstraint.activate([
            cover.topAnchor.constraint(equalTo: view.topAnchor),
            cover.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            cover.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            cover.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor)
        ])
        if #available(iOS 15.0, *) {
            watch = webView?.observe(\.themeColor, options: [.initial, .new]) { [weak self] web, _ in
                let colour = web.themeColor
                DispatchQueue.main.async { self?.apply(colour) }
            }
        }
    }

    private func apply(_ colour: UIColor?) {
        guard let colour = colour else { return }
        cover.backgroundColor = colour
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        colour.getRed(&r, green: &g, blue: &b, alpha: &a)
        lightText = (0.299 * r + 0.587 * g + 0.114 * b) < 0.6
        setNeedsStatusBarAppearanceUpdate()
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return lightText ? .lightContent : .darkContent
    }
}
