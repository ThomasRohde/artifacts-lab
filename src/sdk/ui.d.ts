declare namespace UI {
  type Point = { label: string; value: number | null }
  function Chart(props: {
    points: Point[]
    kind?: 'area' | 'line' | 'bar' | 'sparkline'
    height?: number
    color?: string
    label?: string
  }): React.ReactElement
  function Gauge(props: {
    value: number
    size?: number
    label?: string
    color?: string
  }): React.ReactElement
  function Heatmap(props: {
    points: Point[]
    rows?: number
    color?: string
    label?: string
  }): React.ReactElement
  function Metric(props: {
    title: string
    value: React.ReactNode
    note?: React.ReactNode
  }): React.ReactElement
}
