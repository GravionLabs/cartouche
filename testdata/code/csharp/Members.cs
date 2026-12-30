namespace Shop.Members;

public interface IStore<T> where T : class
{
    T? Find(Guid id);

    static abstract IStore<T> Create(params object[] options);
}

public abstract partial class Store<T>(ILogger log) : IStore<T> where T : class
{
    public const int Limit = 100;
    private readonly Dictionary<Guid, List<T?>[]> _items = new();
    public event Action<T>? Added, Removed;

    public T? this[Guid id] => Find(id);
    public static Store<T> operator +(Store<T> a, Store<T> b) => a;
    ~Store() { }

    partial void OnAdded(T item);

    T? IStore<T>.Find(Guid id) => null;

    protected internal abstract (int Count, string Name) Count<TKey>(ref TKey key, int top = 10);
#if NET
    internal required string Name { get; init; }
#else
    internal string Name { get; set; }
#endif
}

public record Entry(
    Guid Id,
    Dictionary<string,
        int> Values);
