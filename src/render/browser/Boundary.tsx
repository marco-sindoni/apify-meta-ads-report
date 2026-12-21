import { Component, type ReactNode } from 'react';

interface Props {
    fallback: string;
    children?: ReactNode;
}

/** One failing section must not hide the rest of the report (FR-010). */
export class Boundary extends Component<Props, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError(): { failed: boolean } {
        return { failed: true };
    }

    componentDidCatch(error: unknown): void {
        console.warn('Report section failed', error instanceof Error ? error.message : error);
    }

    render(): ReactNode {
        if (this.state.failed) return <div className="r-unavailable">{this.props.fallback}</div>;
        return this.props.children;
    }
}
