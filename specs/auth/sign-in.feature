@domain:auth @synthetic
Feature: Signing in
  When a person signs in with Google, they want to land back in the app they
  started from, so signing in never strands them.

  Rule: Signing in with Google lands the person back in the app they started from
    No counter-example: the team checks this from outside, and nothing a person does is refused.

    Scenario: People are offered Google sign-in and not Apple sign-in
      Then people are offered Google sign-in and not Apple sign-in

    Scenario: Starting a Google sign-in hands the person to Google with the way back
      Then starting a Google sign-in hands the person to Google with the way back to the app

    Scenario: Google agrees to send people back after they sign in
      Then Google agrees to send people back to the app after they sign in

    Scenario: A person finishing signing in on the web knows whether it worked
      When a person on the web finishes signing in
      Then the app on the web knows whether they are signed in

  Rule: Google lets the app sign people in, and a finished sign-in signs the person in to the app
    No counter-example: the team checks this from outside, and nothing a person does is refused.

    Scenario: Google recognises the app when it signs a person in
      Then Google recognises the app when it finishes signing a person in

    Scenario: The team's own account finishing signing in is signed in to the app
      When the team's own account finishes signing in on the web
      Then the app knows who they are
      And they are still signed in when they come back to the app
