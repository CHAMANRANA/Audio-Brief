import { Navbar } from './components/navbar'
import { Routes, Route, Navigate } from 'react-router'
import { Dashboard } from './pages/Dashboard'
import { Configure } from './pages/Configure'
import { History } from './pages/History'
import { Result } from './pages/Result'





// importing bootstrap css and js
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap/dist/js/bootstrap.bundle.min.js'

export const isFixture = import.meta.env.VITE_USE_FIXTURE === 'true';


function App() {
  
  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path='/dashboard' element={<Dashboard></Dashboard>}></Route>
        <Route path='/history' element={<History></History>}></Route>
        <Route path='/result/:id' element={<Result></Result>}></Route>
        <Route path='/configure' element={<Configure></Configure>}></Route>
      </Routes>
    </>
  )

}

export default App
