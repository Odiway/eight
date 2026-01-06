'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Loader2,
  RefreshCw
} from 'lucide-react';

interface DailySummary {
  message: string;
  taskCount: number;
  totalHours: number;
  hasWarnings: boolean;
}

interface QuickSuggestion {
  label: string;
  query: string;
}

export function AIDashboardWidget() {
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const response = await fetch('/api/ai/chat');
      const data = await response.json();
      
      if (data.success) {
        setSummary(data.dailySummary);
      } else {
        setError(data.error);
      }
    } catch (err) {
      setError('Veri yüklenemedi');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  if (isLoading) {
    return (
      <div className="bg-gradient-to-br from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 rounded-2xl p-6 border border-blue-200 dark:border-blue-800">
        <div className="flex items-center justify-center gap-3 py-8">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          <span className="text-gray-600 dark:text-gray-400">AI asistan yükleniyor...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-gradient-to-br from-red-50 to-orange-50 dark:from-red-900/20 dark:to-orange-900/20 rounded-2xl p-6 border border-red-200 dark:border-red-800">
        <div className="text-center py-4">
          <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-2" />
          <p className="text-red-600 dark:text-red-400">{error}</p>
          <button 
            onClick={fetchSummary}
            className="mt-3 text-sm text-blue-600 hover:underline flex items-center gap-1 mx-auto"
          >
            <RefreshCw className="w-4 h-4" /> Tekrar dene
          </button>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-gradient-to-br from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 rounded-2xl p-6 border border-blue-200 dark:border-blue-800"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">AI Asistan</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Günlük özetiniz</p>
          </div>
        </div>
        <button 
          onClick={fetchSummary}
          className="p-2 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
        >
          <RefreshCw className="w-4 h-4 text-gray-500" />
        </button>
      </div>

      {/* Summary Stats */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="bg-white dark:bg-gray-800 rounded-xl p-3">
            <div className="flex items-center gap-2 text-blue-600 mb-1">
              <Calendar className="w-4 h-4" />
              <span className="text-xs font-medium">Bugün</span>
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{summary.taskCount}</p>
            <p className="text-xs text-gray-500">görev</p>
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-xl p-3">
            <div className="flex items-center gap-2 text-purple-600 mb-1">
              <Clock className="w-4 h-4" />
              <span className="text-xs font-medium">Tahmini</span>
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{summary.totalHours}</p>
            <p className="text-xs text-gray-500">saat</p>
          </div>
        </div>
      )}

      {/* Status */}
      <div className={`flex items-center gap-2 p-3 rounded-xl mb-4 ${
        summary?.hasWarnings 
          ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
          : 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
      }`}>
        {summary?.hasWarnings ? (
          <>
            <AlertTriangle className="w-4 h-4" />
            <span className="text-sm">Dikkat edilmesi gereken görevler var</span>
          </>
        ) : (
          <>
            <CheckCircle2 className="w-4 h-4" />
            <span className="text-sm">Her şey yolunda görünüyor</span>
          </>
        )}
      </div>

      {/* Quick Actions */}
      <div className="space-y-2">
        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Hızlı Sorular</p>
        <div className="space-y-1.5">
          {[
            'Bugün ne yapmalıyım?',
            'En acil görevlerim neler?',
            'İş yükümü analiz et'
          ].map((query, index) => (
            <button
              key={index}
              className="w-full flex items-center justify-between p-2.5 bg-white dark:bg-gray-800 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors group"
            >
              <span className="text-sm text-gray-700 dark:text-gray-300">{query}</span>
              <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-blue-600 transition-colors" />
            </button>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="mt-4 pt-4 border-t border-blue-200 dark:border-blue-800">
        <p className="text-xs text-center text-gray-500 dark:text-gray-400">
          Sağ alttaki 💫 butonu ile AI asistana ulaşabilirsiniz
        </p>
      </div>
    </motion.div>
  );
}
