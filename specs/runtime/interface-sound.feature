@domain:runtime
Feature: The app answers what a person does with its sounds
  When a person presses something or changes a setting, they want the app to
  answer with its sounds, so they know it took what they did without looking.

  Rule: The app answers a press or a changed setting with its sounds only while sounds are on

    Scenario: A changed setting is answered with sounds
      Given Alice has turned sounds on
      And Alice has chosen to work offline
      When Alice stops working offline in Settings
      Then Alice's app plays its sounds

    Scenario: A press in Settings is answered with sounds
      Given Alice has turned sounds on
      When Alice presses About after Settings opens
      Then Alice's app plays its sounds

    Scenario: A changed setting stays silent with sounds off
      Given Alice has turned sounds off
      And Alice has chosen to work offline
      When Alice stops working offline in Settings
      Then Alice's app stays silent

    Scenario: A press in Settings stays silent with sounds off
      Given Alice has turned sounds off
      When Alice presses About after Settings opens
      Then Alice's app stays silent
