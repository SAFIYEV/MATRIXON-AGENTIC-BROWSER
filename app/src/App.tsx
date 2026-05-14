import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import ShellApp from './shell/ShellApp'
import SettingsPage from './shell/SettingsPage'

function RoutedViews() {
  const location = useLocation()
  return (
    <div key={location.pathname} className="lb-animate-page-in h-full min-h-0">
      <Routes location={location}>
        <Route path="/" element={<ShellApp />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <RoutedViews />
    </HashRouter>
  )
}
