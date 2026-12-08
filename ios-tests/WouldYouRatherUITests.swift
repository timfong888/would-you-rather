import XCTest
import StoreKitTest

/// UI tests for the in-app purchase and unlock flows.
///
/// Purchase simulation requires the app to be configured with an RC iOS key
/// (EXPO_PUBLIC_RC_IOS_KEY set at build time). Without a key the app's purchase
/// layer reports isAvailable = false, so purchase-dependent tests are skipped.
///
/// Navigation and paywall-UI tests run unconditionally on the simulator.
final class WouldYouRatherUITests: XCTestCase {
    var app: XCUIApplication!
    var session: SKTestSession?

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        // Pass the StoreKit config so Apple serves product metadata without App Store Connect.
        // Testing.storekit must be in the app's bundle (added by scripts/add_uitest_target.rb).
        if let configURL = Bundle(for: type(of: self)).url(forResource: "Testing", withExtension: "storekit") {
            _ = configURL // confirms file is bundled; SKTestSession reads it by name
        }
        if let sess = try? SKTestSession(configurationFileNamed: "Testing") {
            sess.disableDialogs = true
            sess.clearTransactions()
            session = sess
        }
    }

    override func tearDownWithError() throws {
        session?.clearTransactions()
        session = nil
    }

    // MARK: – Navigation (no RC key required)

    /// App launches and the home screen is visible.
    func testLaunch() throws {
        app.launch()
        XCTAssertTrue(app.staticTexts["Would You Rather?"].waitForExistence(timeout: 30))
    }

    /// Navigating to a grown-up category shows the category header and PLAY ALL.
    func testCategoryOpens() throws {
        app.launch()
        XCTAssertTrue(app.staticTexts["Would You Rather?"].waitForExistence(timeout: 30))

        let timeTraveler = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'TIME TRAVELER'")).firstMatch
        if !timeTraveler.waitForExistence(timeout: 5) {
            app.swipeUp()
        }
        timeTraveler.tap()

        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'PLAY ALL'")).firstMatch.waitForExistence(timeout: 20))
    }

    /// A free question renders its "WOULD YOU RATHER" prompt.
    func testFreeQuestionRenders() throws {
        app.launch()
        XCTAssertTrue(app.staticTexts["Would You Rather?"].waitForExistence(timeout: 30))

        let timeTraveler = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'TIME TRAVELER'")).firstMatch
        if !timeTraveler.waitForExistence(timeout: 5) { app.swipeUp() }
        timeTraveler.tap()

        let playAll = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'PLAY ALL'")).firstMatch
        XCTAssertTrue(playAll.waitForExistence(timeout: 20))
        playAll.tap()

        XCTAssertTrue(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'WOULD YOU RATHER'")).firstMatch
                .waitForExistence(timeout: 20),
            "Question screen did not render"
        )
    }

    /// Kids section shows the parental gate on a locked question; a wrong answer is rejected.
    func testParentalGateRejectsWrongAnswer() throws {
        app.launch()
        XCTAssertTrue(app.staticTexts["Would You Rather?"].waitForExistence(timeout: 30))

        // Switch to Kids.
        app.buttons["With kids"].tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Pick a topic'")).firstMatch.waitForExistence(timeout: 20))

        // Open a category with locked questions.
        let tinyChoices = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Tiny Choices'")).firstMatch
        if !tinyChoices.waitForExistence(timeout: 5) { app.swipeUp() }
        tinyChoices.tap()

        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'PLAY ALL'")).firstMatch.waitForExistence(timeout: 20))

        // Find and tap a locked question (🔒).
        let locked = app.buttons.matching(NSPredicate(format: "label CONTAINS '🔒'")).firstMatch
        if !locked.waitForExistence(timeout: 5) { app.swipeDown() }
        locked.tap()

        // Parental gate should appear.
        XCTAssertTrue(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Grown-ups only'")).firstMatch.waitForExistence(timeout: 20),
            "Parental gate did not appear"
        )

        // Type a wrong answer and submit.
        let answerField = app.textFields.firstMatch
        XCTAssertTrue(answerField.waitForExistence(timeout: 10))
        answerField.tap()
        answerField.typeText("1")
        app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'CONTINUE'")).firstMatch.tap()

        // Rejection message; buy button is NOT shown.
        XCTAssertTrue(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'not right'")).firstMatch.waitForExistence(timeout: 10),
            "Wrong-answer rejection message not shown"
        )
        XCTAssertFalse(
            app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Unlock'")).firstMatch.waitForExistence(timeout: 3),
            "Buy button shown after wrong parental-gate answer"
        )
    }

    /// Adult paywall appears when a locked question is tapped.
    func testAdultPaywallVisible() throws {
        app.launch()
        XCTAssertTrue(app.staticTexts["Would You Rather?"].waitForExistence(timeout: 30))

        let timeTraveler = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'TIME TRAVELER'")).firstMatch
        if !timeTraveler.waitForExistence(timeout: 5) { app.swipeUp() }
        timeTraveler.tap()

        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'PLAY ALL'")).firstMatch.waitForExistence(timeout: 20))

        // Scroll until a locked question (🔒) is visible.
        var locked = app.buttons.matching(NSPredicate(format: "label CONTAINS '🔒'")).firstMatch
        var attempts = 0
        while !locked.waitForExistence(timeout: 2) && attempts < 5 {
            app.swipeUp()
            locked = app.buttons.matching(NSPredicate(format: "label CONTAINS '🔒'")).firstMatch
            attempts += 1
        }
        locked.tap()

        // Paywall header (MORE DILEMMAS) must appear.
        XCTAssertTrue(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'MORE DILEMMAS'")).firstMatch.waitForExistence(timeout: 20),
            "Paywall did not appear after tapping a locked question"
        )
    }

    // MARK: – Purchase simulation (requires EXPO_PUBLIC_RC_IOS_KEY in the build)

    /// After a simulated StoreKit purchase, the previously-locked category unlocks.
    ///
    /// Skipped automatically when no RC key was embedded (the app reports
    /// isAvailable = false, and the paywall buy button is absent).
    func testSimulatedPurchaseUnlocksCategory() throws {
        guard ProcessInfo.processInfo.environment["PURCHASE_TESTS_ENABLED"] == "1" else {
            throw XCTSkip("Purchase tests require EXPO_PUBLIC_RC_IOS_KEY — set the secret to enable")
        }
        guard let session = session else {
            throw XCTSkip("SKTestSession unavailable — Testing.storekit not bundled")
        }

        app.launch()
        XCTAssertTrue(app.staticTexts["Would You Rather?"].waitForExistence(timeout: 30))

        let timeTraveler = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'TIME TRAVELER'")).firstMatch
        if !timeTraveler.waitForExistence(timeout: 5) { app.swipeUp() }
        timeTraveler.tap()

        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'PLAY ALL'")).firstMatch.waitForExistence(timeout: 20))

        // Confirm a locked question exists before the purchase.
        var locked = app.buttons.matching(NSPredicate(format: "label CONTAINS '🔒'")).firstMatch
        var attempts = 0
        while !locked.waitForExistence(timeout: 2) && attempts < 5 {
            app.swipeUp()
            locked = app.buttons.matching(NSPredicate(format: "label CONTAINS '🔒'")).firstMatch
            attempts += 1
        }
        XCTAssertTrue(locked.exists, "No locked question found before purchase — test setup issue")

        // Inject the purchase directly via StoreKit (no payment sheet).
        try session.buy(productIdentifier: "wyr_unlock_time_traveler")

        // Give the app 10 s to process the StoreKit transaction and re-render.
        // The RC SDK will call its listener, the context will refresh, and the lock icon will disappear.
        let stillLocked = app.buttons.matching(NSPredicate(format: "label CONTAINS '🔒'")).firstMatch
        let expectation = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "exists == false"),
            object: stillLocked
        )
        let result = XCTWaiter.wait(for: [expectation], timeout: 10)
        XCTAssertEqual(result, .completed, "Lock icon still visible 10 s after simulated purchase")
    }

    /// After a simulated purchase, Restore Purchases surfaces the same entitlement.
    func testRestorePurchasesRecovery() throws {
        guard ProcessInfo.processInfo.environment["PURCHASE_TESTS_ENABLED"] == "1" else {
            throw XCTSkip("Purchase tests require EXPO_PUBLIC_RC_IOS_KEY — set the secret to enable")
        }
        guard let session = session else {
            throw XCTSkip("SKTestSession unavailable — Testing.storekit not bundled")
        }

        // Pre-seed a completed transaction.
        try session.buy(productIdentifier: "wyr_unlock_time_traveler")

        app.launch()
        XCTAssertTrue(app.staticTexts["Would You Rather?"].waitForExistence(timeout: 30))

        // Open Settings to find Restore.
        let settingsButton = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'settings'")).firstMatch
        XCTAssertTrue(settingsButton.waitForExistence(timeout: 10), "Settings button not found")
        settingsButton.tap()

        let restoreButton = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Restore'")).firstMatch
        XCTAssertTrue(restoreButton.waitForExistence(timeout: 10), "Restore button not found in Settings")
        restoreButton.tap()

        // After restore completes, the unlocked category should show no paywall.
        // Navigate back to Time Traveler.
        app.navigationBars.buttons.firstMatch.tap() // back
        let timeTraveler = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'TIME TRAVELER'")).firstMatch
        if !timeTraveler.waitForExistence(timeout: 5) { app.swipeUp() }
        timeTraveler.tap()

        // After restore, locked questions should be absent.
        XCTAssertFalse(
            app.buttons.matching(NSPredicate(format: "label CONTAINS '🔒'")).firstMatch.waitForExistence(timeout: 10),
            "Locked question still present after Restore Purchases"
        )
    }
}
