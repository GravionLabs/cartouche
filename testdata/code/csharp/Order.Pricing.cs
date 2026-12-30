namespace Shop.Orders
{
    abstract partial class Order
    {
        private partial class Discount { }

        public delegate void Repriced(Order order, decimal before);
    }

    public interface IPriced
    {
        decimal Total();
    }
}
