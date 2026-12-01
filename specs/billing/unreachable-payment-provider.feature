@domain:billing
Feature: Paid access while the payment provider cannot be reached
  When the payment provider cannot be reached, a Plus member wants to keep
  what they paid for and the team wants nobody to get Plus without paying,
  so a short time out of reach never takes paid access away and a long one
  never gives it away.

  Rule: Paid access lasts 7 days past the period end while the payment provider cannot be reached

    Scenario: Six days past the period end without reaching the payment provider, access is still paid
      Given Alice has subscribed to Plus
      And Alice's billing period has run out while the payment provider cannot be reached
      When 6 days pass
      Then Alice has paid access
      And Alice is told their membership could not be confirmed yet

    Scenario: Eight days past the period end without reaching the payment provider, access is free but the membership is kept
      Given Alice has subscribed to Plus
      And Alice's billing period has run out while the payment provider cannot be reached
      When 8 days pass
      Then Alice has free access
      And Alice is not offered to subscribe

  Rule: Paid access comes back as soon as the payment provider can be reached again
    No counter-example: while it still cannot be reached, the first rule applies.

    Scenario: A Plus member whose paid access stopped has it again once the payment provider can be reached
      Given Alice's paid access has stopped after 8 days past the period end without reaching the payment provider
      And the payment provider can be reached again
      When Alice views the billing plans
      Then Alice has paid access within 30 seconds

  Rule: A payment the payment provider never confirmed gives no paid access while it cannot be reached
    No counter-example: a confirmed payment gives paid access, as in subscribing.

    Scenario: An unconfirmed payment stays without paid access while the payment provider cannot be reached
      Given Alice has paid at checkout and the payment provider has not yet confirmed it
      And the payment provider cannot be reached
      When 8 days pass
      Then Alice has free access
