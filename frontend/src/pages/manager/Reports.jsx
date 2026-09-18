import { useEffect, useState } from "react";
import axios from "axios";
import {
  BarChart3,
  Package,
  ShoppingCart,
  AlertTriangle,
  Users,
} from "lucide-react";

const Reports = () => {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchReports = async () => {
      try {
        const token = localStorage.getItem("token");

        const response = await axios.get(
          "http://localhost:5001/api/reports/dashboard",
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        setStats(response.data);
      } catch (err) {
        console.error(err);
        setError("Unable to load dashboard reports.");
      } finally {
        setLoading(false);
      }
    };

    fetchReports();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 p-6 text-white">
        <p>Loading reports...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 p-6 text-red-400">
        {error}
      </div>
    );
  }

  const cards = [
    {
      title: "Total Orders",
      value: stats?.totalOrders ?? 0,
      icon: ShoppingCart,
    },
    {
      title: "Products",
      value: stats?.totalProducts ?? 0,
      icon: Package,
    },
    {
      title: "Customers",
      value: stats?.totalCustomers ?? 0,
      icon: Users,
    },
    {
      title: "Shortages",
      value: stats?.totalShortages ?? 0,
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 p-6 text-white">
      <div className="mb-8 flex items-center gap-3">
        <BarChart3 size={32} />
        <div>
          <h1 className="text-3xl font-bold">Reports Dashboard</h1>
          <p className="text-slate-400">
            Warehouse and business performance overview
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;

          return (
            <div
              key={card.title}
              className="rounded-xl border border-slate-800 bg-slate-900 p-5"
            >
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm text-slate-400">{card.title}</span>
                <Icon size={22} className="text-slate-300" />
              </div>

              <p className="text-3xl font-bold">{card.value}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Reports;