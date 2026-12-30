using System.Collections.Generic;
using Shop.Values;

namespace Shop.Orders;

public class Invoice : Entity<int>, IPriced
{
    private readonly List<Order.Line> _lines = new();

    public Invoice? Corrects { get; init; }

    public Dictionary<string, Money> Fees { get; } = new();

    public decimal Total() => 0m;

    public Percent Discount(Weight weight) => default;
}
