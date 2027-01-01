import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createExpense,
  deleteExpense,
  fetchExpenses,
  updateExpense,
} from '../api/client.js';
import Navbar from '../components/Navbar.jsx';
import { formatINR } from '../utils/currency.js';

const PRESET_CATEGORIES = [
  'Food',
  'Travel',
  'Housing',
  'Utilities',
  'Entertainment',
  'Shopping',
  'Health',
  'Other',
];

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function emptyForm() {
  return {
    title: '',
    amount: '',
    category: 'Food',
    spentOn: getTodayDateString(),
  };
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [form, setForm] = useState(() => emptyForm());
  const [formKey, setFormKey] = useState(0);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const titleInputRef = useRef(null);
  const focusTitleRef = useRef(false);

  useEffect(() => {
    if (focusTitleRef.current) {
      focusTitleRef.current = false;
      titleInputRef.current?.focus();
    }
  }, [formKey]);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchExpenses();
      setExpenses(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) {
        setError(err.message || 'Could not load expenses.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const categoryOptions = useMemo(() => {
    const seen = new Map();
    for (const expense of expenses) {
      const key = expense.category.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, expense.category.trim());
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    if (categoryFilter === 'ALL') {
      return expenses;
    }
    const target = categoryFilter.toLowerCase();
    return expenses.filter((e) => e.category.trim().toLowerCase() === target);
  }, [expenses, categoryFilter]);

  const filteredTotal = useMemo(() => {
    return filteredExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  }, [filteredExpenses]);

  const overallTotal = useMemo(() => {
    return expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  }, [expenses]);

  const formDatalistCategories = useMemo(() => {
    const merged = new Map();
    for (const cat of [...PRESET_CATEGORIES, ...categoryOptions]) {
      const key = cat.toLowerCase();
      if (!merged.has(key)) {
        merged.set(key, cat);
      }
    }
    return Array.from(merged.values());
  }, [categoryOptions]);

  function handleFieldChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function startEdit(expense) {
    setEditingId(expense.id);
    setPendingDeleteId(null);
    setError('');
    setStatusMessage('');
    setForm({
      title: expense.title,
      amount: String(expense.amount),
      category: expense.category,
      spentOn: expense.spentOn,
    });
    focusTitleRef.current = true;
    setFormKey((k) => k + 1);
    requestAnimationFrame(() => {
      titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  function resetForm({ focusTitle = false } = {}) {
    setEditingId(null);
    setForm(emptyForm());
    focusTitleRef.current = focusTitle;
    // Remount form inputs so browser :user-invalid / :user-valid state is cleared cleanly.
    setFormKey((k) => k + 1);
  }

  function cancelEdit() {
    resetForm({ focusTitle: true });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setStatusMessage('');

    const payload = {
      title: form.title.trim(),
      amount: Number(form.amount),
      category: form.category.trim(),
      spentOn: form.spentOn,
    };

    if (!payload.title || !payload.category || !payload.spentOn || !(payload.amount > 0)) {
      setError('Please fill in all fields with a valid positive amount.');
      return;
    }

    setSaving(true);
    try {
      if (editingId !== null) {
        const updated = await updateExpense(editingId, payload);
        setExpenses((prev) =>
          sortExpenses(prev.map((item) => (item.id === editingId ? updated : item)))
        );
        resetForm({ focusTitle: true });
        setStatusMessage('Expense updated.');
      } else {
        const created = await createExpense(payload);
        setExpenses((prev) => sortExpenses([created, ...prev]));
        resetForm({ focusTitle: true });
        setStatusMessage('Expense added.');
      }
    } catch (err) {
      if (err.status !== 401) {
        setError(err.message || 'Could not save expense.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete(id) {
    setError('');
    setStatusMessage('');
    setDeletingId(id);
    try {
      await deleteExpense(id);
      setExpenses((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) {
        cancelEdit();
      }
      setPendingDeleteId(null);
      setStatusMessage('Expense deleted.');
    } catch (err) {
      if (err.status !== 401) {
        setError(err.message || 'Could not delete expense.');
      }
    } finally {
      setDeletingId(null);
    }
  }

  function sortExpenses(list) {
    return [...list].sort((a, b) => {
      if (a.spentOn !== b.spentOn) {
        return a.spentOn < b.spentOn ? 1 : -1;
      }
      return b.id - a.id;
    });
  }

  useEffect(() => {
    if (categoryFilter !== 'ALL') {
      const stillExists = categoryOptions.some(
        (c) => c.toLowerCase() === categoryFilter.toLowerCase()
      );
      if (!stillExists) {
        setCategoryFilter('ALL');
      }
    }
  }, [categoryOptions, categoryFilter]);

  return (
    <div className="app-shell">
      <Navbar />

      <main className="container">
        <div className="summary-grid" aria-label="Expense summary">
          <div className="stat-card">
            <span className="stat-label">
              {categoryFilter === 'ALL' ? 'Total spent' : `Total (${categoryFilter})`}
            </span>
            <strong className="stat-value" data-testid="total-amount">
              {formatINR(filteredTotal)}
            </strong>
            {categoryFilter !== 'ALL' && (
              <span className="stat-sub">Overall: {formatINR(overallTotal)}</span>
            )}
          </div>

          <div className="stat-card">
            <span className="stat-label">Expenses shown</span>
            <strong className="stat-value">{filteredExpenses.length}</strong>
            <span className="stat-sub">
              {categoryFilter === 'ALL'
                ? 'All categories'
                : `Filtered from ${expenses.length} total`}
            </span>
          </div>

          <div className="stat-card filter-card">
            <label htmlFor="category-filter" className="stat-label">
              Filter by category
            </label>
            <select
              id="category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">All categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        {statusMessage && (
          <div className="alert alert-success" role="status">
            {statusMessage}
          </div>
        )}

        <section className="card" aria-labelledby="expense-form-heading">
          <div className="card-header">
            <h2 id="expense-form-heading">
              {editingId !== null ? 'Edit expense' : 'Add expense'}
            </h2>
            {editingId !== null && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={cancelEdit}>
                Cancel edit
              </button>
            )}
          </div>

          <form key={formKey} className="expense-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="expense-title">Title</label>
              <input
                ref={titleInputRef}
                id="expense-title"
                name="title"
                type="text"
                maxLength={120}
                value={form.title}
                onChange={handleFieldChange}
                required
                aria-invalid="false"
                data-error="expense-title-error"
                placeholder="e.g., Groceries"
              />
              <div id="expense-title-error" className="error-msg">
                <span role="img" aria-label="Error">!</span> Enter a title.
              </div>
            </div>

            <div className="field">
              <label htmlFor="expense-amount">Amount (₹)</label>
              <input
                id="expense-amount"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={form.amount}
                onChange={handleFieldChange}
                required
                aria-invalid="false"
                data-error="expense-amount-error"
                placeholder="120.00"
              />
              <div id="expense-amount-error" className="error-msg">
                <span role="img" aria-label="Error">!</span> Enter an amount greater than 0.
              </div>
            </div>

            <div className="field">
              <label htmlFor="expense-category">Category</label>
              <input
                id="expense-category"
                name="category"
                type="text"
                list="category-suggestions"
                maxLength={60}
                value={form.category}
                onChange={handleFieldChange}
                required
                aria-invalid="false"
                data-error="expense-category-error"
                placeholder="Food"
              />
              <datalist id="category-suggestions">
                {formDatalistCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
              <div id="expense-category-error" className="error-msg">
                <span role="img" aria-label="Error">!</span> Enter a category.
              </div>
            </div>

            <div className="field">
              <label htmlFor="expense-date">Date</label>
              <input
                id="expense-date"
                name="spentOn"
                type="date"
                value={form.spentOn}
                onChange={handleFieldChange}
                required
                aria-invalid="false"
                data-error="expense-date-error"
              />
              <div id="expense-date-error" className="error-msg">
                <span role="img" aria-label="Error">!</span> Select a valid date.
              </div>
            </div>

            <div className="form-submit-cell">
              <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
                {saving
                  ? 'Saving…'
                  : editingId !== null
                    ? 'Save changes'
                    : 'Add expense'}
              </button>
            </div>
          </form>
        </section>

        <section className="card" aria-labelledby="expenses-list-heading">
          <div className="card-header">
            <h2 id="expenses-list-heading">Expenses</h2>
            {categoryFilter !== 'ALL' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCategoryFilter('ALL')}
              >
                Clear filter
              </button>
            )}
          </div>

          {loading ? (
            <p className="empty-state">Loading expenses…</p>
          ) : filteredExpenses.length === 0 ? (
            <div className="empty-state">
              <p>
                {categoryFilter === 'ALL'
                  ? 'No expenses yet. Add your first expense above.'
                  : `No expenses found in "${categoryFilter}".`}
              </p>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="expenses-list-heading"
              className="table-wrapper"
            >
              <table className="expenses-table">
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    <th scope="col">Category</th>
                    <th scope="col">Date</th>
                    <th scope="col" className="num-col">Amount (₹)</th>
                    <th scope="col" className="actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((expense) => (
                    <tr
                      key={expense.id}
                      className={editingId === expense.id ? 'row-editing' : undefined}
                    >
                      <th scope="row">{expense.title}</th>
                      <td>
                        <span className="category-badge">{expense.category}</span>
                      </td>
                      <td>{expense.spentOn}</td>
                      <td className="num-col amount-cell">
                        {formatINR(expense.amount)}
                      </td>
                      <td className="actions-col">
                        {pendingDeleteId === expense.id ? (
                          <div className="action-group">
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={deletingId === expense.id}
                              onClick={() => confirmDelete(expense.id)}
                            >
                              {deletingId === expense.id ? 'Deleting…' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={deletingId === expense.id}
                              onClick={() => setPendingDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="action-group">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => startEdit(expense)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => setPendingDeleteId(expense.id)}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
