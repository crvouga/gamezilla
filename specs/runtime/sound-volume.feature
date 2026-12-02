@domain:runtime
Feature: Choose how loud the app's sounds are
  When the app's sounds are too loud or too quiet for where a person is, they
  want to set the volume in Settings, so the sounds suit them without turning
  them off.

  Rule: A volume is offered in Settings only while sounds are on

    Scenario: Settings offers a volume with sounds on
      Given Alice has turned sounds on
      When Alice opens Settings
      Then Alice is offered a volume in Settings

    Scenario: Settings offers no volume with sounds off
      Given Alice has turned sounds off
      When Alice opens Settings
      Then Alice is not offered a volume in Settings

  Rule: The volume a person sets is kept after the app closes

    Scenario: A chosen volume stays after the app closes
      Given Alice has turned sounds on
      And Alice has set the volume to 40 percent in Settings
      When Alice closes and reopens the app
      Then Alice's volume is 40 percent

  Rule: A volume above zero is heard and a volume of zero is silent

    Scenario: A press is heard at a chosen volume
      Given Alice has turned sounds on
      And Alice has set the volume to 40 percent in Settings
      When Alice opens About in Settings
      Then Alice's app plays its sounds

    Scenario: A press is silent at a volume of zero
      Given Alice has turned sounds on
      And Alice has set the volume to 0 percent in Settings
      When Alice opens About in Settings
      Then Alice's app stays silent
