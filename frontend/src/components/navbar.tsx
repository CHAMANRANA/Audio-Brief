import { NavLink } from "react-router"
import { isFixture } from "../App"

export function Navbar() {

    const linkClass = ({ isActive }: { isActive: boolean }) =>
        `nav-link${isActive ? " active" : ""}`;

    return (
        <>
            <nav className="navbar navbar-expand-lg bg-body-tertiary sticky-top">
                <div className="container-fluid">
                    <NavLink className="navbar-brand" to="/dashboard">
                        <img src="favicon.svg" alt="Logo" width="30" height="24" />
                    </NavLink>
                    <button className="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarSupportedContent" aria-controls="navbarSupportedContent" aria-expanded="false" aria-label="Toggle navigation">
                        <span className="navbar-toggler-icon"></span>
                    </button>
                    <div className="collapse navbar-collapse" id="navbarSupportedContent">
                        <ul className="navbar-nav me-auto mb-2 mb-lg-0">
                            <li className="nav-item">
                                <NavLink className={linkClass} to="/dashboard">Dashboard</NavLink>
                            </li>
                            <li className="nav-item">
                                <NavLink className={linkClass} to="/history">History</NavLink>
                            </li>
                            <li className="nav-item">
                                <NavLink className={linkClass} to="/configure">Configure</NavLink>
                            </li>
                            {isFixture && (<li className="nav-item">
                                <span className="nav-link disabled">Fixture Enabled</span>
                            </li>)}
                        </ul>
                    </div>
                </div>
            </nav>
        </>
    )
}
