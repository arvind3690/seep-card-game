'use client';

import type { AdminDashboard } from '@seep/shared';
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { errorText, PageTitle, StatCard } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { adminApi } from '@/lib/admin-api';

const GOLD = '#D4AF37';
const SKY = '#38BDF8';
const MODE_COLORS: Record<string, string> = { FOUR: GOLD, THREE: SKY, TWO: '#F472B6' };
const tooltipStyle = {
  background: '#0d1412',
  border: '1px solid rgba(212,175,55,0.3)',
  fontSize: 12,
};

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => {
    adminApi
      .dashboard()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err: unknown) => setError(errorText(err)));
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  return (
    <div className="space-y-5" data-testid="admin-dashboard">
      <PageTitle title="Dashboard">
        <Button variant="ghost" size="sm" onClick={refresh} aria-label="Refresh">
          <RefreshCw className="size-4" />
        </Button>
      </PageTitle>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!data ? (
        <p className="text-sm text-foreground/60">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            <StatCard label="Online now" value={data.onlineUsers} hint="distinct connected users" />
            <StatCard
              label="Active rooms"
              value={data.activeRooms}
              hint={`${data.playingRooms} playing`}
            />
            <StatCard label="Games today" value={data.gamesToday} />
            <StatCard label="Games 7d / 30d" value={`${data.games7d} / ${data.games30d}`} />
            <StatCard label="Users" value={data.totalUsers.toLocaleString()} />
            <StatCard label="Open reports" value={data.openReports} />
            <StatCard
              label="Avg match"
              value={data.avgMatchMinutes === null ? '—' : `${data.avgMatchMinutes} min`}
              hint={data.avgDealsPerMatch === null ? undefined : `${data.avgDealsPerMatch} deals`}
            />
            <StatCard label="Seeps / deal" value={data.seepsPerDeal ?? '—'} hint="last 30 days" />
            <StatCard
              label="Bot seats"
              value={data.botSeatShare === null ? '—' : `${Math.round(data.botSeatShare * 100)}%`}
              hint="of all seats, 30 days"
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <section className="rounded-lg border border-white/10 p-3 xl:col-span-2">
              <h2 className="mb-2 text-sm text-foreground/70">Matches per day (30 days)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.gamesPerDay}>
                    <CartesianGrid stroke="rgba(255,255,255,0.06)" />
                    <XAxis
                      dataKey="day"
                      tick={{ fontSize: 10, fill: '#999' }}
                      tickFormatter={(d: string) => d.slice(5)}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#999' }} width={30} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="games"
                      name="Started"
                      stroke={GOLD}
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="finished"
                      name="Finished"
                      stroke={SKY}
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="rounded-lg border border-white/10 p-3">
              <h2 className="mb-2 text-sm text-foreground/70">Table sizes (30 days)</h2>
              <div className="h-64">
                {data.modeSplit.length === 0 ? (
                  <p className="pt-20 text-center text-sm text-foreground/40">No matches yet</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.modeSplit}
                        dataKey="games"
                        nameKey="mode"
                        innerRadius={50}
                        outerRadius={85}
                        label
                      >
                        {data.modeSplit.map((m) => (
                          <Cell key={m.mode} fill={MODE_COLORS[m.mode] ?? GOLD} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>
          </div>
          <section className="rounded-lg border border-white/10 p-3">
            <h2 className="mb-2 text-sm text-foreground/70">Finished vs abandoned/live per day</h2>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.gamesPerDay.map((d) => ({ ...d, other: d.games - d.finished }))}
                >
                  <XAxis
                    dataKey="day"
                    tick={{ fontSize: 10, fill: '#999' }}
                    tickFormatter={(d: string) => d.slice(5)}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#999' }} width={30} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="finished" stackId="a" name="Finished" fill={SKY} />
                  <Bar dataKey="other" stackId="a" name="Abandoned / live" fill="#6b7280" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
