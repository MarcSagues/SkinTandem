import UIKit

/// The address of a page that is not SkinTandem, with a way back.
final class AddressBar: UIView {
    var onClose: () -> Void = {}
    private let label = UILabel()

    override init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = true
        isHidden = true
        backgroundColor = .secondarySystemBackground
        let lock = UIImageView(image: UIImage(systemName: "lock.fill"))
        lock.tintColor = .secondaryLabel
        lock.setContentHuggingPriority(.required, for: .horizontal)
        label.font = .preferredFont(forTextStyle: .subheadline)
        label.adjustsFontForContentSizeCategory = true
        label.lineBreakMode = .byTruncatingHead // The end of the host is the part that matters.
        let close = UIButton(type: .system, primaryAction: UIAction(title: String(localized: "Cancel")) { [weak self] _ in self?.onClose() })
        close.setContentCompressionResistancePriority(.required, for: .horizontal)
        close.setContentHuggingPriority(.required, for: .horizontal)
        let row = UIStackView(arrangedSubviews: [lock, label, close])
        row.spacing = 8
        row.alignment = .center
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        NSLayoutConstraint.activate([
            row.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 16),
            row.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -16),
            row.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
    }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError("Not used") }

    func show(_ url: URL?) { label.text = url?.host }
}

final class OfflineView: UIView {
    init(retry: @escaping () -> Void) {
        super.init(frame: .zero)
        backgroundColor = UIColor(named: "Launch")
        let title = UILabel(), text = UILabel()
        title.text = String(localized: "No connection")
        title.font = .preferredFont(forTextStyle: .title2)
        title.textColor = .white
        text.text = String(localized: "SkinTandem needs the internet to show skins and trades. Check your connection and try again.")
        text.font = .preferredFont(forTextStyle: .body)
        text.textColor = UIColor(white: 0.75, alpha: 1)
        text.numberOfLines = 0
        text.textAlignment = .center
        var style = UIButton.Configuration.filled()
        style.baseBackgroundColor = UIColor(red: 1, green: 0.616, blue: 0.039, alpha: 1)
        style.baseForegroundColor = .black
        style.title = String(localized: "Try again")
        let button = UIButton(configuration: style, primaryAction: UIAction { _ in retry() })
        button.accessibilityIdentifier = "retry"
        let column = UIStackView(arrangedSubviews: [title, text, button])
        column.axis = .vertical
        column.alignment = .center
        column.spacing = 14
        column.translatesAutoresizingMaskIntoConstraints = false
        addSubview(column)
        NSLayoutConstraint.activate([
            column.centerYAnchor.constraint(equalTo: centerYAnchor),
            column.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 32),
            column.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -32),
        ])
    }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError("Not used") }
}
