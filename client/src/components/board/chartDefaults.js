export const CHART_PALETTE = ["#2f8159", "#2563eb", "#e11d48", "#d97706", "#7c3aed", "#0891b2", "#ec4899", "#16a34a"];

export function defaultChartData(chartType = "bar") {
  const titles = { bar: "Quarterly revenue", line: "Weekly active users", pie: "Traffic sources", donut: "Time spent" };
  const data =
    chartType === "line"
      ? [
          { label: "W1", value: 120 },
          { label: "W2", value: 180 },
          { label: "W3", value: 150 },
          { label: "W4", value: 240 },
          { label: "W5", value: 290 },
        ]
      : chartType === "pie" || chartType === "donut"
        ? [
            { label: "Search", value: 45 },
            { label: "Social", value: 25 },
            { label: "Direct", value: 20 },
            { label: "Other", value: 10 },
          ]
        : [
            { label: "Q1", value: 32 },
            { label: "Q2", value: 48 },
            { label: "Q3", value: 41 },
            { label: "Q4", value: 64 },
          ];
  return { chartType, title: titles[chartType] || titles.bar, data };
}
