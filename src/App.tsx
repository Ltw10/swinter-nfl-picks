import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { BoardPage } from './pages/BoardPage'
import { StatsPage } from './pages/StatsPage'
import { SettingsPage } from './pages/SettingsPage'
import { UsersPage } from './pages/UsersPage'
import { StandingsPage } from './pages/StandingsPage'
import { WeekPage } from './pages/WeekPage'
import { Shell } from './shell'
import { PoolProvider } from './store'

export function App() {
  return (
    <PoolProvider>
      <HashRouter>
        <Shell>
          <Routes>
            <Route path="/" element={<BoardPage />} />
            <Route path="/week/:weekId" element={<WeekPage />} />
            <Route path="/standings" element={<StandingsPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/pot" element={<Navigate to="/stats" replace />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </Shell>
      </HashRouter>
    </PoolProvider>
  )
}
