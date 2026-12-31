# Notes and frames: an example

A free note, a note to a class and two frames:

```yaml
kind: class-diagram
version: 1
name: Payment with notes and frames
description: A checkout pays through a provider that can be exchanged, with notes and frames that explain it.
classes:
  - id: cart
    name: Cart
    methods:
      - visibility: +
        name: total
        returns: Money
  - id: checkout
    name: Checkout
    methods:
      - visibility: +
        name: pay
        params: "amount: Money"
        returns: Receipt
  - id: payment-provider
    name: PaymentProvider
    stereotype: interface
    methods:
      - visibility: +
        name: charge
        params: "amount: Money"
        returns: Receipt
  - id: card-provider
    name: CardProvider
  - id: invoice-provider
    name: InvoiceProvider
relations:
  - id: cart-checkout
    kind: association
    from: cart
    to: checkout
    navigable: to
  - id: checkout-provider
    kind: association
    from: checkout
    to: payment-provider
    navigable: to
  - id: card-realizes-provider
    kind: realization
    from: card-provider
    to: payment-provider
  - id: invoice-realizes-provider
    kind: realization
    from: invoice-provider
    to: payment-provider
annotations:
  - id: open-question
    type: note
    text: Refunds are not drawn yet.
  - id: why-interface
    type: note
    text: The checkout does not know who takes the money.
    to: payment-provider
  - id: ordering
    type: frame
    name: Ordering
    color: blue
    around:
      - cart
      - checkout
  - id: providers
    type: frame
    name: Providers
    color: teal
    around:
      - payment-provider
      - card-provider
      - invoice-provider
```
