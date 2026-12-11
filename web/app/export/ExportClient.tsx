'use client'

import { useState } from 'react'
import { Download, FileText, Code, Table, CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { DbStats } from '@/lib/db'

interface ExportClientProps {
  stats: DbStats
}

type ExportFormat = 'json' | 'csv' | 'markdown'

const FORMAT_CONFIG: Record<ExportFormat, { label: string; description: string; icon: React.ReactNode; ext: string }> = {
  json: {
    label: 'JSON',
    description: 'Machine-readable format with all fields and nested data',
    icon: <Code className="w-5 h-5" />,
    ext: 'json',
  },
  csv: {
    label: 'CSV',
    description: 'Spreadsheet-compatible format, opens in Excel or Google Sheets',
    icon: <Table className="w-5 h-5" />,
    ext: 'csv',
  },
  markdown: {
    label: 'Markdown',
    description: 'Formatted list organised by learning level, great for sharing',
    icon: <FileText className="w-5 h-5" />,
    ext: 'md',
  },
}

export function ExportClient({ stats }: ExportClientProps) {
  const [format, setFormat] = useState<ExportFormat>('json')
  const [minScore, setMinScore] = useState('0')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const handleExport = async () => {
    setExporting(true)
    setExportError(null)
    try {
      const params = new URLSearchParams({ format })
      if (parseInt(minScore) > 0) params.set('min_score', minScore)

      const res = await fetch(`/api/export?${params}`)
      if (!res.ok) throw new Error(`Export failed (${res.status})`)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `youtube-videos.${FORMAT_CONFIG[format].ext}`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">Export</h1>
        <p className="text-sm text-muted-foreground mt-1">Download your video library in various formats</p>
      </div>

      {/* Stats summary */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold">{stats.total_videos}</div>
              <div className="text-xs text-muted-foreground">Total videos</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">{stats.total_analyzed}</div>
              <div className="text-xs text-muted-foreground">Analysed</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-blue-600">{stats.total_watched}</div>
              <div className="text-xs text-muted-foreground">Watched</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Format selection */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Export Format</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(Object.entries(FORMAT_CONFIG) as [ExportFormat, typeof FORMAT_CONFIG[ExportFormat]][]).map(([key, cfg]) => (
            <button
              key={key}
              onClick={() => setFormat(key)}
              className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors ${
                format === key
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/40 hover:bg-accent'
              }`}
            >
              <div className={format === key ? 'text-primary' : 'text-muted-foreground'}>
                {cfg.icon}
              </div>
              <div className="flex-1">
                <div className="text-sm font-medium">{cfg.label}</div>
                <div className="text-xs text-muted-foreground">{cfg.description}</div>
              </div>
              {format === key && <CheckCircle className="w-4 h-4 text-primary flex-none" />}
            </button>
          ))}
        </CardContent>
      </Card>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Filters</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Minimum relevance score</label>
            <div className="flex gap-2">
              {[
                { value: '0', label: 'All videos' },
                { value: '40', label: 'Score 40+' },
                { value: '60', label: 'Score 60+' },
                { value: '80', label: 'Score 80+' },
              ].map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setMinScore(opt.value)}
                  className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                    minScore === opt.value
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-xs text-muted-foreground pt-1">
            Estimated export size:{' '}
            <span className="text-foreground">
              {minScore === '0'
                ? stats.total_videos
                : `up to ${stats.total_analyzed}`}{' '}
              videos
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Export button */}
      {exportError && (
        <p className="text-xs text-red-500 bg-red-50 border border-red-200 rounded px-3 py-2">{exportError}</p>
      )}

      <Button
        onClick={handleExport}
        disabled={exporting || stats.total_videos === 0}
        className="w-full gap-2"
        size="lg"
      >
        <Download className="w-4 h-4" />
        {exporting ? 'Generating...' : `Export as ${FORMAT_CONFIG[format].label}`}
      </Button>
    </div>
  )
}
