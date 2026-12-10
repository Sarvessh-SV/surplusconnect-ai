"use client";

import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function DemandForecastChart({
  data,
}: {
  data: Array<{
    day_label: string;
    total_predicted_need_kg: number;
    total_confidence_low_kg: number;
    total_confidence_high_kg: number;
  }>;
}) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-border-subtle text-sm text-ink-muted">
        No demand forecast data loaded yet.
      </div>
    );
  }

  return (
    <div className="h-64 w-full" aria-label="7-day predictive demand forecast chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 14, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="emeraldFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#A3D65C" stopOpacity={0.36} />
              <stop offset="95%" stopColor="#A3D65C" stopOpacity={0.04} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#DFE6DC" />
          <XAxis
            dataKey="day_label"
            tick={{ fontSize: 12, fill: "#68756D" }}
            axisLine={{ stroke: "#DFE6DC" }}
          />
          <YAxis
            tick={{ fontSize: 12, fill: "#68756D" }}
            axisLine={{ stroke: "#DFE6DC" }}
            unit=" kg"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#FFFFFF",
              borderColor: "#DFE6DC",
              borderRadius: "0.75rem",
              fontSize: "0.75rem",
              color: "#202923",
            }}
          />
          <Area
            type="monotone"
            dataKey="total_confidence_high_kg"
            name="Upper Bound (kg)"
            stroke="#A3D65C"
            fill="#EAF4D9"
            strokeWidth={1.5}
          />
          <Area
            type="monotone"
            dataKey="total_predicted_need_kg"
            name="Predicted Demand (kg)"
            stroke="#344B3C"
            fill="url(#emeraldFill)"
            strokeWidth={2.5}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

const CATEGORY_COLORS = [
  "#344B3C",
  "#4B7349",
  "#A3D65C",
  "#68756D",
  "#26382C",
  "#7FA84B",
];

const DARK_CATEGORY_COLORS = [
  "#A3D65C",
  "#EAF4D9",
  "#7FA84B",
  "#68756D",
  "#8BC34A",
  "#4B7349",
];

export function CategoryBreakdownChart({
  data,
  variant = "light",
}: {
  data: Array<{ category: string; quantity_kg: number }>;
  variant?: "light" | "dark";
}) {
  const isDark = variant === "dark";

  if (!data || data.length === 0) {
    return (
      <div
        className={`flex h-56 items-center justify-center rounded-xl border border-dashed text-sm ${
          isDark
            ? "border-white/15 text-[#A7B5AC]"
            : "border-border-subtle text-ink-muted"
        }`}
      >
        List surplus batches to view category volume.
      </div>
    );
  }

  const formatted = data.map((d) => ({
    ...d,
    label: d.category.replace("_", " "),
  }));

  const palette = isDark ? DARK_CATEGORY_COLORS : CATEGORY_COLORS;
  const tickColor = isDark ? "#CBD5CF" : "#68756D";
  const gridColor = isDark ? "rgba(255,255,255,0.1)" : "#DFE6DC";
  const axisColor = isDark ? "rgba(255,255,255,0.18)" : "#DFE6DC";

  return (
    <div className="h-56 w-full" aria-label="Surplus weight breakdown by food category">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={formatted} margin={{ top: 10, right: 14, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: tickColor }}
            axisLine={{ stroke: axisColor }}
          />
          <YAxis
            tick={{ fontSize: 11, fill: tickColor }}
            axisLine={{ stroke: axisColor }}
            unit=" kg"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? "#202923" : "#FFFFFF",
              borderColor: isDark ? "#344B3C" : "#DFE6DC",
              borderRadius: "0.75rem",
              fontSize: "0.75rem",
              color: isDark ? "#FFFFFF" : "#202923",
            }}
          />
          <Bar dataKey="quantity_kg" name="Quantity (kg)" radius={[8, 8, 0, 0]}>
            {formatted.map((entry, idx) => (
              <Cell
                key={entry.category}
                fill={palette[idx % palette.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

