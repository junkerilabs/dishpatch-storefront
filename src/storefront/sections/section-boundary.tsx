"use client";

import { Component, type ReactNode } from "react";

/**
 * Leaves a section out when drawing it fails in the browser, so the rest of
 * the page stays. Failures while loading are caught earlier, in render.tsx.
 */
export class SectionBoundary extends Component<
  { name: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn(`Section ${this.props.name} failed and was left out:`, error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
