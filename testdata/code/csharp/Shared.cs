namespace Shop
{
    public abstract class Entity<TId> where TId : struct
    {
        public TId Id { get; protected set; } = default!;
    }

    public class Page<T>
    {
        public IReadOnlyList<T> Items { get; } = [];
    }

    public class Page { }

    namespace Values
    {
        public record Money(decimal Amount, string Currency);

        public readonly record struct Percent(decimal Value);

        public struct Weight { public double Grams; }
    }
}

#if NET
static class Program { }
#endif
