"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  getToken,
  removeToken,
  fetchDashboardSummary,
  toggleHabitToday,
  fetchHabitHistory,
  createTask,
  updateTask,
  deleteTask,
  createHabit,
  deleteHabit,
  DashboardSummary,
  DashboardTaskItem,
  DashboardHabitItem,
} from "@/lib/api";
import {
  formatShortLocalDateTime,
  localInputToUtcIso,
  toLocalInputValue,
} from "@/lib/datetime";

// ─── Priority pill helper ────────────────────────────────────────────────────
const PRIORITY_STYLES: Record<string, string> = {
  high: "bg-red-950/80 border-red-700 text-red-300",
  medium: "bg-amber-950/80 border-amber-700 text-amber-300",
  low: "bg-green-950/80 border-green-700 text-green-300",
};
function PriorityPill({ level }: { level: string }) {
  const cls = PRIORITY_STYLES[level?.toLowerCase()] ?? PRIORITY_STYLES.medium;
  return (
    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${cls} uppercase tracking-wide`}>
      {level}
    </span>
  );
}

// ─── Stat Card ───────────────────────────────────────────────────────────────
function StatCard({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: string;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  accent?: string;
}) {
  return (
    <div className={`bg-zinc-900 border ${accent ?? "border-zinc-800"} rounded-2xl p-5 flex flex-col gap-2`}>
      <div className="flex items-center gap-2 text-zinc-400 text-xs font-medium uppercase tracking-wider">
        <span>{icon}</span>
        {label}
      </div>
      <div className="text-3xl font-extrabold text-zinc-100">{value}</div>
      {sub && <div className="text-xs text-zinc-500">{sub}</div>}
    </div>
  );
}

// ─── Inline Task Edit Modal ───────────────────────────────────────────────────
function TaskEditModal({
  task,
  goals,
  onClose,
  onSave,
}: {
  task: DashboardTaskItem;
  goals: { id: number; title: string }[];
  onClose: () => void;
  onSave: (
    id: number,
    data: {
      title: string;
      description?: string;
      due_date?: string | null;
      priority_level: string;
      goal_id?: number | null;
    }
  ) => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [dueDate, setDueDate] = useState(
    task.due_date ? toLocalInputValue(task.due_date) : ""
  );
  const [priority, setPriority] = useState(task.priority_level ?? "medium");
  const [goalId, setGoalId] = useState<string>(task.goal_id ? String(task.goal_id) : "");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave(task.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        due_date: dueDate ? localInputToUtcIso(dueDate) : null,
        priority_level: priority,
        goal_id: goalId ? Number(goalId) : null,
      });
      onClose();
    } catch {
      alert("Failed to save task");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
        <h3 className="text-lg font-bold text-zinc-100">Edit Task</h3>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-zinc-400 mb-1 block">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="text-xs text-zinc-400 mb-1 block">Description (Optional)</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
            />
          </div>

          <div>
            <label className="text-xs text-zinc-400 mb-1 block">Due Date & Time (Optional)</label>
            <input
              type="datetime-local"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-zinc-400 mb-1 block">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-zinc-400 mb-1 block">Goal Link</label>
              <select
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Standalone (None)</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-lg border border-zinc-700 text-sm text-zinc-400 hover:text-zinc-200 hover:border-zinc-500 transition"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white transition disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Habit History Modal ──────────────────────────────────────────────────────
function HabitHistoryModal({
  habit,
  onClose,
}: {
  habit: DashboardHabitItem;
  onClose: () => void;
}) {
  const [dates, setDates] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchHabitHistory(habit.id)
      .then(setDates)
      .catch(() => setDates([]))
      .finally(() => setLoading(false));
  }, [habit.id]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-zinc-100">
            📅 {habit.name} — History
          </h3>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-200 text-xl">✕</button>
        </div>

        {loading ? (
          <p className="text-sm text-zinc-500 text-center py-6">Loading…</p>
        ) : dates.length === 0 ? (
          <p className="text-sm text-zinc-500 text-center py-6">No completions yet.</p>
        ) : (
          <ul className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
            {dates.map((d) => (
              <li
                key={d}
                className="flex items-center gap-2 text-sm text-zinc-300 bg-zinc-800/60 rounded-lg px-3 py-2"
              >
                <span className="text-green-400">✓</span>
                {new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {
                  weekday: "short",
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ─── Main Dashboard Page ──────────────────────────────────────────────────────
export default function DashboardPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Task view tab: 'focus' (today + overdue) | 'all' (all standalone & goal tasks)
  const [taskTab, setTaskTab] = useState<"focus" | "all">("focus");

  // Modal states
  const [editingTask, setEditingTask] = useState<DashboardTaskItem | null>(null);
  const [historyHabit, setHistoryHabit] = useState<DashboardHabitItem | null>(null);

  // Create standalone/goal task form
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskGoalId, setTaskGoalId] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);

  // Create habit form
  const [habitName, setHabitName] = useState("");
  const [habitFrequency, setHabitFrequency] = useState("daily");
  const [habitTarget, setHabitTarget] = useState(1);
  const [creatingHabit, setCreatingHabit] = useState(false);

  // Toggling states
  const [togglingHabits, setTogglingHabits] = useState<Set<number>>(new Set());

  const loadDashboard = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setError(null);
      const data = await fetchDashboardSummary();
      setSummary(data);
    } catch (err: any) {
      if (err?.message?.includes("Session expired") || err?.message?.includes("credentials")) {
        removeToken();
        router.push("/login");
        return;
      }
      if (!silent) {
        setError(err?.message || "Failed to load dashboard. Please refresh.");
      }
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.push("/login");
      return;
    }
    loadDashboard(false);
  }, [router, loadDashboard]);

  // ── Optimistic Task Handlers (0ms UI feedback) ──────────────────────────────

  const handleToggleTask = async (task: DashboardTaskItem) => {
    if (!summary) return;
    const nextCompleted = !task.is_completed;
    const prevSummary = summary;

    const patchItem = (item: DashboardTaskItem): DashboardTaskItem =>
      item.id === task.id ? { ...item, is_completed: nextCompleted } : item;

    const nextItems = summary.tasks.items.map(patchItem);
    const nextAllItems = (summary.tasks.all_items ?? summary.tasks.items).map(patchItem);
    const wasFocusToday = summary.tasks.items.some((t) => t.id === task.id && !t.is_overdue);
    const completedDelta = wasFocusToday ? (nextCompleted ? 1 : -1) : 0;
    const overdueDelta = task.is_overdue ? (nextCompleted ? -1 : 1) : 0;

    setSummary({
      ...summary,
      tasks: {
        ...summary.tasks,
        completed_today: Math.max(0, summary.tasks.completed_today + completedDelta),
        overdue_count: Math.max(0, summary.tasks.overdue_count + overdueDelta),
        items: nextItems,
        all_items: nextAllItems,
      },
    });

    try {
      await updateTask(task.id, { is_completed: nextCompleted });
      loadDashboard(true);
    } catch {
      setSummary(prevSummary);
      alert("Failed to update task");
    }
  };

  const handleSaveTask = async (
    id: number,
    data: {
      title: string;
      description?: string;
      due_date?: string | null;
      priority_level: string;
      goal_id?: number | null;
    }
  ) => {
    await updateTask(id, data);
    await loadDashboard(true);
    if (data.due_date) {
      setTimeout(() => loadDashboard(true), 1800);
    }
  };

  const handleDeleteTask = async (id: number) => {
    if (!summary || !confirm("Delete this task?")) return;
    const prevSummary = summary;
    setSummary({
      ...summary,
      tasks: {
        ...summary.tasks,
        items: summary.tasks.items.filter((t) => t.id !== id),
        all_items: (summary.tasks.all_items ?? []).filter((t) => t.id !== id),
      },
    });
    try {
      await deleteTask(id);
      loadDashboard(true);
    } catch {
      setSummary(prevSummary);
      alert("Failed to delete task");
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setCreatingTask(true);
    try {
      const utcDue = taskDueDate ? localInputToUtcIso(taskDueDate) : undefined;
      await createTask({
        title: taskTitle.trim(),
        description: taskDescription.trim() || undefined,
        due_date: utcDue,
        priority_level: taskPriority,
        goal_id: taskGoalId ? Number(taskGoalId) : null,
      });
      setTaskTitle("");
      setTaskDescription("");
      setTaskDueDate("");
      setTaskPriority("medium");
      setTaskGoalId("");
      await loadDashboard(true);
      // If created with a due date, refresh silently after webhook callback writes reminder_id
      if (utcDue) {
        setTimeout(() => loadDashboard(true), 1800);
      } else {
        // If created without a due date, switch to All Tasks so user sees it right away
        setTaskTab("all");
      }
    } catch {
      alert("Failed to create task");
    } finally {
      setCreatingTask(false);
    }
  };

  // ── Optimistic Habit Handlers ───────────────────────────────────────────────

  const handleToggleHabit = async (habitId: number) => {
    if (!summary) return;
    const prevSummary = summary;
    const targetHabit = summary.habits.items.find((h) => h.id === habitId);
    if (!targetHabit) return;

    const nextDone = !targetHabit.completed_today;
    const streakGuess = nextDone
      ? targetHabit.current_streak + 1
      : Math.max(0, targetHabit.current_streak - 1);

    setTogglingHabits((prev) => new Set(prev).add(habitId));
    setSummary({
      ...summary,
      habits: {
        ...summary.habits,
        completed_today: Math.max(
          0,
          summary.habits.completed_today + (nextDone ? 1 : -1)
        ),
        items: summary.habits.items.map((h) =>
          h.id === habitId
            ? {
                ...h,
                completed_today: nextDone,
                current_streak: streakGuess,
                longest_streak: Math.max(h.longest_streak, streakGuess),
              }
            : h
        ),
      },
    });

    try {
      const res = await toggleHabitToday(habitId);
      setSummary((cur) => {
        if (!cur) return cur;
        const nextItems = cur.habits.items.map((h) =>
          h.id === habitId
            ? {
                ...h,
                completed_today: res.completed_today,
                current_streak: res.current_streak,
                longest_streak: res.longest_streak,
              }
            : h
        );
        return {
          ...cur,
          habits: {
            ...cur.habits,
            completed_today: nextItems.filter((h) => h.completed_today).length,
            items: nextItems,
          },
        };
      });
    } catch {
      setSummary(prevSummary);
      alert("Failed to toggle habit");
    } finally {
      setTogglingHabits((prev) => {
        const next = new Set(prev);
        next.delete(habitId);
        return next;
      });
    }
  };

  const handleDeleteHabit = async (id: number) => {
    if (!summary || !confirm("Delete this habit?")) return;
    const prevSummary = summary;
    const nextItems = summary.habits.items.filter((h) => h.id !== id);
    setSummary({
      ...summary,
      habits: {
        total_habits: nextItems.length,
        completed_today: nextItems.filter((h) => h.completed_today).length,
        items: nextItems,
      },
    });
    try {
      await deleteHabit(id);
    } catch {
      setSummary(prevSummary);
      alert("Failed to delete habit");
    }
  };

  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitName.trim()) return;
    setCreatingHabit(true);
    try {
      await createHabit({
        name: habitName.trim(),
        frequency_type: habitFrequency,
        target_count: Number(habitTarget),
      });
      setHabitName("");
      setHabitTarget(1);
      await loadDashboard(true);
    } catch {
      alert("Failed to create habit");
    } finally {
      setCreatingHabit(false);
    }
  };

  // ── Initial Loading / Error states ──────────────────────────────────────────

  if (loading && !summary) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-zinc-400 text-sm">Loading your dashboard…</p>
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="bg-zinc-900 border border-red-800 rounded-2xl p-8 text-center max-w-sm space-y-4">
          <p className="text-red-400 text-sm">{error ?? "No data available."}</p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => loadDashboard(false)}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold transition"
            >
              Retry
            </button>
            <button
              onClick={() => {
                removeToken();
                router.push("/login");
              }}
              className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold text-zinc-300 transition"
            >
              Log In Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { tasks, habits, goals, weekly_completion_rate } = summary;
  const allTaskItems = tasks.all_items ?? tasks.items;
  const visibleTasks = taskTab === "focus" ? tasks.items : allTaskItems;

  return (
    <>
      {/* ── Modals ── */}
      {editingTask && (
        <TaskEditModal
          task={editingTask}
          goals={goals}
          onClose={() => setEditingTask(null)}
          onSave={handleSaveTask}
        />
      )}
      {historyHabit && (
        <HabitHistoryModal
          habit={historyHabit}
          onClose={() => setHistoryHabit(null)}
        />
      )}

      <div className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8">
        <div className="max-w-6xl mx-auto space-y-8">

          {/* ── Page Title ── */}
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold bg-gradient-to-r from-blue-400 to-indigo-500 bg-clip-text text-transparent">
              Dashboard
            </h1>
            <p className="text-xs text-zinc-500 mt-1">
              {new Date(`${summary.today}T12:00:00`).toLocaleDateString(undefined, {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </p>
          </div>

          {/* ── A. Daily Executive Metrics ── */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* 7-Day Completion Rate */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-zinc-400 text-xs font-medium uppercase tracking-wider">
                <span>📈</span>
                7-Day Completion Rate
              </div>
              <div className="text-3xl font-extrabold text-zinc-100">
                {weekly_completion_rate.toFixed(0)}%
              </div>
              <div className="w-full bg-zinc-800 rounded-full h-2.5">
                <div
                  className="h-2.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-500"
                  style={{ width: `${Math.min(weekly_completion_rate, 100)}%` }}
                />
              </div>
            </div>

            {/* Overdue Alert */}
            <StatCard
              icon="⚠️"
              label="Overdue Tasks"
              value={
                <span className={tasks.overdue_count > 0 ? "text-red-400" : "text-green-400"}>
                  {tasks.overdue_count}
                </span>
              }
              sub={tasks.overdue_count > 0 ? "Needs your attention" : "All caught up!"}
              accent={tasks.overdue_count > 0 ? "border-red-800" : "border-zinc-800"}
            />

            {/* Completed Today */}
            <StatCard
              icon="✅"
              label="Completed Today"
              value={`${tasks.completed_today} / ${tasks.total_today}`}
              sub={`${habits.completed_today} of ${habits.total_habits} habits done`}
            />
          </section>

          {/* ── B. Tasks (Focus + Standalone Task Creation) ── */}
          <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <span>🎯</span>
                <span>{taskTab === "focus" ? "Today's Focus Tasks" : "All Tasks"}</span>
              </h2>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setTaskTab("focus")}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    taskTab === "focus"
                      ? "bg-indigo-600 text-white"
                      : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Today &amp; Overdue ({tasks.items.length})
                </button>
                <button
                  onClick={() => setTaskTab("all")}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    taskTab === "all"
                      ? "bg-indigo-600 text-white"
                      : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  All Tasks ({allTaskItems.length})
                </button>
              </div>
            </div>

            {visibleTasks.length === 0 ? (
              <p className="text-sm text-zinc-500 text-center py-6">
                {taskTab === "focus"
                  ? "No tasks due today. Switch to All Tasks or add a standalone task below!"
                  : "No tasks yet. Create your first task below!"}
              </p>
            ) : (
              <div className="space-y-2">
                {visibleTasks.map((task) => (
                  <div
                    key={task.id}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border transition ${
                      task.is_completed
                        ? "bg-zinc-950/40 border-zinc-800/50 opacity-60"
                        : task.is_overdue
                        ? "bg-red-950/20 border-red-900/50 hover:border-red-700"
                        : "bg-zinc-950/60 border-zinc-800/80 hover:border-zinc-700"
                    }`}
                  >
                    {/* Checkbox */}
                    <button
                      onClick={() => handleToggleTask(task)}
                      className={`mt-0.5 w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition ${
                        task.is_completed
                          ? "bg-green-500 border-green-500"
                          : "border-zinc-600 hover:border-indigo-400"
                      }`}
                    >
                      {task.is_completed && (
                        <span className="text-white text-[10px] font-bold">✓</span>
                      )}
                    </button>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium truncate ${task.is_completed ? "line-through text-zinc-500" : "text-zinc-200"}`}>
                        {task.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <PriorityPill level={task.priority_level} />
                        {task.goal_title ? (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-950/70 border border-indigo-800/80 text-indigo-300">
                            🎯 {task.goal_title}
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-400">
                            Standalone
                          </span>
                        )}
                        {task.is_overdue && !task.is_completed && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-red-950/80 border-red-700 text-red-300 uppercase tracking-wide">
                            Overdue
                          </span>
                        )}
                        {task.due_date && (
                          <span className="text-[10px] text-zinc-500">
                            📅 {formatShortLocalDateTime(task.due_date)}
                          </span>
                        )}
                        {task.reminder_id && (
                          <span
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-700 text-emerald-300 flex items-center gap-1"
                            title={`Synced to Google Calendar (Event ID: ${task.reminder_id})`}
                          >
                            <span>📅</span>
                            <span>GCal Synced</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => setEditingTask(task)}
                        className="text-zinc-500 hover:text-indigo-400 p-1 transition"
                        title="Edit task"
                      >
                        ✏️
                      </button>
                      <button
                        onClick={() => handleDeleteTask(task.id)}
                        className="text-zinc-500 hover:text-red-400 text-sm p-1 transition"
                        title="Delete task"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Create Standalone / Goal Task Form (matches Habits pattern) */}
            <details className="group">
              <summary className="cursor-pointer text-sm text-indigo-400 hover:text-indigo-300 font-medium list-none flex items-center gap-1 select-none">
                <span className="group-open:rotate-90 transition-transform inline-block">▶</span>
                Add New Task
              </summary>
              <form onSubmit={handleCreateTask} className="mt-3 space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Task title (e.g. Review weekly sprint, Buy groceries)…"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="text"
                  placeholder="Optional description…"
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="datetime-local"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    aria-label="Due Date & Time"
                    className="px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="high">High Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="low">Low Priority</option>
                  </select>
                  <select
                    value={taskGoalId}
                    onChange={(e) => setTaskGoalId(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">Standalone (No Goal)</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        Goal: {g.title}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={creatingTask}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold transition disabled:opacity-50"
                >
                  {creatingTask ? "Creating…" : "+ Add Task"}
                </button>
              </form>
            </details>
          </section>

          {/* ── C. Habits Tracker ── */}
          <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <span>🔁</span> Habits Tracker
              <span className="ml-auto text-xs font-normal text-zinc-500">
                {habits.completed_today}/{habits.total_habits} done today
              </span>
            </h2>

            {/* Habit List */}
            {habits.items.length === 0 ? (
              <p className="text-sm text-zinc-500 text-center py-4">No habits yet. Create one below!</p>
            ) : (
              <div className="space-y-2">
                {habits.items.map((habit) => {
                  const isToggling = togglingHabits.has(habit.id);
                  return (
                    <div
                      key={habit.id}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border transition ${
                        habit.completed_today
                          ? "bg-green-950/20 border-green-900/50"
                          : "bg-zinc-950/60 border-zinc-800/80 hover:border-zinc-700"
                      }`}
                    >
                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-zinc-200 truncate">{habit.name}</p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {habit.target_count}× {habit.frequency_type}
                        </p>
                      </div>

                      {/* Streak badges */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-[11px] font-semibold px-2 py-1 rounded-full bg-amber-950/80 border border-amber-800 text-amber-300 flex items-center gap-1">
                          🔥 {habit.current_streak}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-1 rounded-full bg-purple-950/80 border border-purple-800 text-purple-300 flex items-center gap-1">
                          🏆 {habit.longest_streak}
                        </span>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          onClick={() => handleToggleHabit(habit.id)}
                          disabled={isToggling}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                            habit.completed_today
                              ? "bg-green-900/50 border-green-700 text-green-300 cursor-default"
                              : "bg-indigo-600/30 hover:bg-indigo-600 border-indigo-500 text-indigo-300 hover:text-white"
                          } disabled:opacity-50`}
                        >
                          {isToggling ? "…" : habit.completed_today ? "Done ✓" : "Mark Done"}
                        </button>
                        <button
                          onClick={() => setHistoryHabit(habit)}
                          className="text-zinc-500 hover:text-blue-400 text-xs transition"
                          title="View history"
                        >
                          📅
                        </button>
                        <button
                          onClick={() => handleDeleteHabit(habit.id)}
                          className="text-zinc-500 hover:text-red-400 text-sm p-0.5 transition"
                          title="Delete habit"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Create Habit Form */}
            <details className="group">
              <summary className="cursor-pointer text-sm text-indigo-400 hover:text-indigo-300 font-medium list-none flex items-center gap-1 select-none">
                <span className="group-open:rotate-90 transition-transform inline-block">▶</span>
                Add New Habit
              </summary>
              <form onSubmit={handleCreateHabit} className="mt-3 space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Habit name (e.g. Read 20 pages)…"
                  value={habitName}
                  onChange={(e) => setHabitName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={habitFrequency}
                    onChange={(e) => setHabitFrequency(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={habitTarget}
                    onChange={(e) => setHabitTarget(Number(e.target.value))}
                    placeholder="Target"
                    className="px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingHabit}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold transition disabled:opacity-50"
                >
                  {creatingHabit ? "Creating…" : "+ Add Habit"}
                </button>
              </form>
            </details>
          </section>

          {/* ── D. Goals Progress ── */}
          {goals.length > 0 && (
            <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <span>🎯</span> Goals Progress
              </h2>

              <div className="space-y-4">
                {goals.map((goal) => (
                  <div key={goal.id} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-zinc-200 truncate max-w-[70%]">
                        {goal.title}
                      </span>
                      <span className="text-xs text-zinc-500 flex-shrink-0">
                        {goal.completed_tasks}/{goal.total_tasks} tasks · {goal.progress_percentage.toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full bg-zinc-800 rounded-full h-2">
                      <div
                        className="h-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700"
                        style={{ width: `${Math.min(goal.progress_percentage, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <a
                href="/goals"
                className="inline-block text-xs text-indigo-400 hover:text-indigo-300 mt-1 transition"
              >
                View all goals →
              </a>
            </section>
          )}

        </div>
      </div>
    </>
  );
}
