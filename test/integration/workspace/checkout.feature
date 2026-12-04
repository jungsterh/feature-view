@shop
Feature: Checkout
  Customers pay for the items in their basket.

  Background:
    Given the customer is signed in
    And the basket contains:
      | item | price |
      | pen  | 2.00  |

  Rule: Payment

    Scenario: Pay by card
      When the customer pays by card
      Then the order is confirmed
      And a receipt is sent

    @slow
    Scenario: Card is declined
      When the customer pays by card
      But the card is declined
      Then the order is not confirmed

    Scenario Outline: Pay with a voucher of <amount>
      When the customer pays with a voucher of <amount>
      Then the remaining balance is <balance>

      Examples: Partial
        | amount | balance |
        | 1.00   | 1.00    |

      @edge
      Examples: Full
        | amount | balance |
        | 2.00   | 0.00    |

  Rule: Delivery

    Scenario: Choose express delivery
      When the customer chooses express delivery
      Then the delivery note says:
        """text
        Express: next working day
        """
