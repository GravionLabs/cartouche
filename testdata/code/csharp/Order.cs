using System;
using System.Collections.Generic;

namespace Shop.Orders;

/// <summary>An order of a customer.</summary>
public partial class Order : Entity<Guid>, IPriced
{
    private readonly List<Line> _lines = new();

    public OrderStatus Status { get; private set; } = OrderStatus.New;

    public decimal Total() => 0m;

    public class Line
    {
        public int Quantity { get; init; }

        private readonly struct Key { }
    }
}

public enum OrderStatus : byte
{
    [Obsolete("Use New")]
    Draft = 0,
    New = 1,
#if LEGACY
    Parked,
#else
    @default,
#endif
    Shipped = New + 2,
}
