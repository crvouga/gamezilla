@domain:runtime
Feature: Read the terms and privacy policy
  When a person wants to understand the app's terms and use of personal data,
  they want to read its terms of service and privacy policy, so they can
  decide whether to use the app.

  Rule: Everyone can read the legal documents from About in Settings
    No counter-example: reading the legal documents does not require an account.

    Scenario Outline: A guest can read a legal document
      Given Alice is a guest
      When Alice opens the "<document>" from About in Settings
      Then Alice can read the "<document>"

      Examples:
        | document         |
        | Privacy Policy   |
        | Terms of Service |

  Rule: Reading legal documents does not need a connection
    No counter-example: these documents remain available after the app has opened.

    Scenario Outline: A person can read a legal document while offline
      Given Alice has chosen to work offline
      When Alice opens the "<document>" from About in Settings
      Then Alice can read the "<document>"

      Examples:
        | document         |
        | Privacy Policy   |
        | Terms of Service |
