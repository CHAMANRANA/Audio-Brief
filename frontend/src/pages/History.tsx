import { useState } from "react";
import { useRecordings } from "../hooks/useRecordings";
import { RecordingsTable } from "../components/recordingsTable";

const PAGE_SIZE = 10;

export function History() {
    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(0);

    const { items, total, loading, error, refresh } = useRecordings({
        search,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
    });

    function handleChanged() {
        if (items.length === 1 && page > 0) {
            setPage((p) => Math.max(0, p - 1));
        } else {
            void refresh();
        }
    }

    function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setSearch(searchInput.trim());
        setPage(0);
    }

    function clearSearch() {
        setSearchInput("");
        setSearch("");
        setPage(0);
    }

    const start = total === 0 ? 0 : page * PAGE_SIZE + 1;
    const end = Math.min(total, (page + 1) * PAGE_SIZE);
    const hasNext = (page + 1) * PAGE_SIZE < total;

    return (
        <div className="container d-flex flex-column gap-3 py-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h1 className="h4 fw-semibold mb-0">History</h1>
                <form className="d-flex gap-2" role="search" onSubmit={handleSubmit}>
                    <input
                        type="search"
                        className="form-control"
                        placeholder="Search by file name or speaker"
                        aria-label="Search recordings"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                    />
                    <button className="btn btn-outline-success" type="submit">
                        Search
                    </button>
                    {(search || searchInput) && (
                        <button className="btn btn-outline-secondary" type="button" onClick={clearSearch}>
                            Clear
                        </button>
                    )}
                </form>
            </div>

            {error && <div className="alert alert-danger mb-0">{error}</div>}

            <RecordingsTable
                items={items}
                showActions
                serialStart={page * PAGE_SIZE + 1}
                onChanged={handleChanged}
            />

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <span className="small text-body-secondary">
                    {loading ? "Loading…" : `Showing ${start}–${end} of ${total}`}
                </span>
                <div className="btn-group">
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        disabled={page === 0}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                        Previous
                    </button>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        disabled={!hasNext}
                        onClick={() => setPage((p) => p + 1)}
                    >
                        Next
                    </button>
                </div>
            </div>
        </div>
    );
}
