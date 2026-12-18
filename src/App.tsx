import { HashRouter, Route, Routes } from 'react-router-dom'
import { BoardPage } from './pages/BoardPage'
import { PotPage } from './pages/PotPage'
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
            <Route path="/pot" element={<PotPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </Shell>
      </HashRouter>
    </PoolProvider>
  )
}
