import { Link } from "react-router"
import { isFixture } from "../App"

export function Navbar() {

    return (
        <>
            <nav className="navbar navbar-expand-lg bg-light sticky-top">
                <div className="container-fluid">
                    <a className="navbar-brand">
                        <img src="favicon.svg" alt="Logo" width="30" height="24" />
                    </a>
                    <button className="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarSupportedContent" aria-controls="navbarSupportedContent" aria-expanded="false" aria-label="Toggle navigation">
                        <span className="navbar-toggler-icon"></span>
                    </button>
                    <div className="collapse navbar-collapse" id="navbarSupportedContent">
                        <ul className="navbar-nav me-auto mb-2 mb-lg-0">
                            <li className="nav-item">
                                <Link className="nav-link active" aria-current="page" to="/dashboard">Dashboard</Link>
                            </li>
                            <li className="nav-item">
                                <Link className="nav-link active" aria-current="page" to="/configure">Configure</Link>
                            </li>
                            {isFixture && (<li className="nav-item">
                                <Link className="nav-link disabled" to="" aria-current="page">Fixture Enabled</Link>
                            </li>)}
                        </ul>
                    </div>
                </div>
            </nav>
        </>
    )
}