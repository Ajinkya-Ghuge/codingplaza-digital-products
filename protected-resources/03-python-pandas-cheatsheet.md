# Module 03 — Python, Pandas & Statistics Cheatsheet (CodingPlaza)

> **Starter Protected Resource** — Replace with your full PDF/ZIP anytime.

## Essential Pandas Patterns
```python
# Deduplicate keeping latest row per user
latest = df.sort_values("updated_at").drop_duplicates("user_id", keep="last")

# Cohort / group aggregations
summary = (
    df.groupby("channel", as_index=False)
      .agg(users=("user_id", "nunique"), revenue=("amount", "sum"))
      .sort_values("revenue", ascending=False)
)

# Conversion rate with safe division
summary["rev_per_user"] = summary["revenue"] / summary["users"].clip(lower=1)
```

## Statistics Quick Sheet
- **Type I Error (α):** False positive (rejecting a true null hypothesis).
- **Type II Error (β):** False negative (missing a real effect). Power = `1 - β` (typically 80%).
- **Central Limit Theorem:** Sampling distribution of the mean approaches Normal as `n` grows.
- **Simpson's Paradox:** A trend appears in segments but reverses when aggregated — always check confounders.

---
*CodingPlaza (@codingplaza1) • FAANG Data Analyst Interview Prep Kit*
