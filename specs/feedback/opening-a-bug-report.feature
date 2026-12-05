@domain:feedback
Feature: Open a bug report from anywhere
  When a person notices a bug, the person wants to start a bug report from
  wherever they are, so the bug is reported while it is still in front of them.

  Rule: Choosing to report a bug opens one bug report
    No counter-example: choosing to report a bug always opens one, and only one.

    Scenario: Choosing to report a bug opens a bug report
      Given Alice's app is working
      When Alice chooses to report a bug
      Then Alice has one bug report open

    Scenario: Choosing to report a bug again keeps the same bug report
      Given Alice has described the bug as "The board froze after a move"
      When Alice chooses to report a bug
      Then Alice has one bug report open
      And Alice's bug report says "The board froze after a move"

  Rule: A person can close a bug report at any time
    No counter-example: closing a bug report is never refused.

    Scenario: A closed bug report takes no place in the app
      Given Alice has opened a bug report
      When Alice closes the bug report
      Then Alice has no bug report open

  Rule: A three-finger press opens a bug report

    Scenario: A three-finger press opens a bug report with a screenshot
      Given Alice's app is working
      When Alice holds three fingers still on the app for one second
      Then Alice has one bug report open
      And the screenshot shows the app as it was before the bug report opened

    Scenario: Two fingers held still for one second open nothing
      Given Alice's app is working
      When Alice holds two fingers still on the app for one second
      Then Alice still has no bug report open

    Scenario: A three-finger tap opens a bug report without holding
      Given Alice's app is working
      When Alice lifts three fingers from the app before one second has passed
      Then Alice has one bug report open

    Scenario: A three-finger press while a bug report is open keeps the same bug report
      Given Alice has described the bug as "The board froze after a move"
      When Alice holds three fingers still on the app for one second
      Then Alice has one bug report open
      And Alice's bug report says "The board froze after a move"

  Rule: A bug report opens even when the app is unusable
    No counter-example: trouble in the app never takes away reporting a bug.

    Scenario: An app that has crashed still opens a bug report
      Given Alice's app has crashed
      When Alice chooses to report a bug
      Then Alice has one bug report open

    Scenario: An app that stays loading still opens a bug report
      Given Alice's app stays loading
      When Alice lifts three fingers from the app before one second has passed
      Then Alice has one bug report open

    Scenario: An app that cannot sign in still opens a bug report
      Given Alice's app cannot sign in
      When Alice chooses to report a bug
      Then Alice has one bug report open

    Scenario: A three-finger press on an app that has crashed still opens a bug report
      Given Alice's app has crashed
      When Alice holds three fingers still on the app for one second
      Then Alice has one bug report open
