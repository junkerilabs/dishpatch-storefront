"use client";

import { InfoIcon, PencilIcon, TrashIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ApiProblem } from "@/api/http";
import { Button, IconButton, LinkButton } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable } from "@/components/admin/data-table";
import { DetailList } from "@/components/admin/detail-list";
import { EditConflict } from "@/components/admin/edit-conflict";
import {
  Check,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/admin/field";
import { FilterSelect, SearchBox } from "@/components/admin/filters";
import { Logo } from "@/components/admin/logo";
import { Notice } from "@/components/admin/notice";
import { Pager } from "@/components/admin/pager";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { StatBand } from "@/components/admin/stat-band";
import { Switch } from "@/components/admin/switch";
import { Tab, TabList, TabPanel, Tabs } from "@/components/admin/tabs";
import { Tip } from "@/components/admin/tip";

// Made-up words and numbers, only to show the components. Nothing here is a
// restaurant's data.

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card data-part={title}>
      <CardHead title={title} />
      <div className="flex flex-wrap items-start gap-3 px-4 pb-4">
        {children}
      </div>
    </Card>
  );
}

const refused = new ApiProblem(
  {
    title: "Too many requests",
    code: "RATE_LIMITED",
    requestId: "req-example",
  },
  new Response(null, { status: 429, headers: { "Retry-After": "120" } }),
);

export function Kit() {
  const [on, setOn] = useState(true);
  const [period, setPeriod] = useState<"day" | "week" | "month">("week");
  const [size, setSize] = useState<"s" | "m" | "l" | "xl">("m");
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <main
      id="main"
      className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4 p-[clamp(16px,2.4vw,28px)]"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-heading text-[26px] leading-[1.08] font-extrabold tracking-[-0.025em]">
          Admin components
        </h1>
        <Logo />
      </div>

      <Part title="Buttons">
        <Button variant="primary">Primary</Button>
        <Button variant="dark">Dark</Button>
        <Button>Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button small>Small</Button>
        <Button variant="dark" disabled>
          Disabled
        </Button>
        <Button variant="dark" busy>
          Saving…
        </Button>
        <LinkButton>Text action</LinkButton>
        <IconButton label="Edit">
          <PencilIcon aria-hidden="true" />
        </IconButton>
        <IconButton label="Remove" disabled>
          <TrashIcon aria-hidden="true" />
        </IconButton>
      </Part>

      <Part title="Fields">
        <div className="grid w-full gap-4 sm:grid-cols-2">
          <Field label="Name" hint="Shown to guests.">
            {(props) => <Input {...props} defaultValue="Example" />}
          </Field>
          <Field label="Email" error="Enter an email address.">
            {(props) => <Input {...props} type="email" defaultValue="nope" />}
          </Field>
          <Field label="Locked">
            {(props) => <Input {...props} disabled defaultValue="Fixed" />}
          </Field>
          <Field label="Kind">
            {(props) => (
              <Select {...props} defaultValue="b">
                <option value="a">First</option>
                <option value="b">Second</option>
              </Select>
            )}
          </Field>
          <Field label="Note" className="sm:col-span-2">
            {(props) => <Textarea {...props} placeholder="Anything to add" />}
          </Field>
          <Check label="Send me a copy" defaultChecked />
          <Check label="Not available" disabled />
        </div>
      </Part>

      <Part title="Switches">
        <Switch label="Taking orders" checked={on} onClick={() => setOn(!on)} />
        <Switch label="Off example" checked={false} />
        <Switch label="Disabled example" checked disabled />
      </Part>

      <Part title="Option pickers">
        <Segmented
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
          ]}
        />
        <Pick
          label="Size"
          value={size}
          onChange={setSize}
          options={[
            { value: "s", label: "Small" },
            { value: "m", label: "Medium" },
            { value: "l", label: "Large" },
            { value: "xl", label: "Extra large", disabled: true },
          ]}
        />
        <Pick
          label="Nothing picked"
          value={undefined}
          onChange={() => {}}
          error="Pick one."
          options={[
            { value: "a", label: "One" },
            { value: "b", label: "Two" },
          ]}
        />
      </Part>

      <Part title="Status tags">
        <Chip>Plain</Chip>
        <Chip tone="ok">Ready</Chip>
        <Chip tone="warn">Waiting</Chip>
        <Chip tone="info">New</Chip>
        <Chip tone="bad">Refused</Chip>
        <Chip tone="ink">Closed</Chip>
        <Chip tone="acc">Live</Chip>
        <Mono>EX-1024</Mono>
      </Part>

      <StatBand
        label="Example numbers"
        stats={[
          { label: "First", value: "42", note: "A line below" },
          { label: "Second", value: "7" },
          { label: "Third", value: "0", note: "Nothing yet" },
          { label: "Fourth", value: "128" },
        ]}
      />

      <Part title="Tabs">
        <Tabs defaultValue="one" className="w-full">
          <TabList aria-label="Example tabs">
            <Tab value="one">First</Tab>
            <Tab value="two">Second</Tab>
            <Tab value="three" disabled>
              Not yet
            </Tab>
          </TabList>
          <TabPanel value="one">The first part.</TabPanel>
          <TabPanel value="two">The second part.</TabPanel>
          <TabPanel value="three">Nothing.</TabPanel>
        </Tabs>
      </Part>

      <Part title="Notices">
        <div className="grid w-full gap-2">
          <Notice quiet tone="ok" title="Saved">
            <p>A good outcome.</p>
          </Notice>
          <Notice quiet tone="info">
            <p>Something to know.</p>
          </Notice>
          <Notice quiet tone="warn">
            <p>Something to look at.</p>
          </Notice>
          <Notice quiet tone="bad" title="Not saved">
            <p>Something went wrong.</p>
          </Notice>
          <ProblemNotice error={refused} onRetry={() => {}} />
        </div>
      </Part>

      <Part title="Dialog and tooltip">
        <Button variant="danger" onClick={() => setAsking(true)}>
          Remove example
        </Button>
        <Tip text="More about this">
          <IconButton label="About this">
            <InfoIcon aria-hidden="true" />
          </IconButton>
        </Tip>
        <ConfirmDialog
          open={asking}
          title="Remove this example?"
          action="Remove example"
          busyAction="Removing…"
          busy={false}
          error={failed ? refused : undefined}
          onConfirm={() => setFailed(true)}
          onClose={() => {
            setAsking(false);
            setFailed(false);
          }}
        >
          <p>It stops showing on this page. Nothing else changes.</p>
        </ConfirmDialog>
      </Part>

      <Card data-part="Table">
        <CardHead title="Table" sub="A stacked list on a phone." />
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          <SearchBox
            label="Search examples"
            placeholder="Search"
            value=""
            onSearch={() => {}}
          />
          <FilterSelect aria-label="Status" defaultValue="all">
            <option value="all">Any status</option>
            <option value="archived">Archived</option>
          </FilterSelect>
        </div>
        <DataTable
          label="Examples"
          rowKey={(row) => row.code}
          empty="No examples."
          sort="name,asc"
          onSort={() => {}}
          rows={[
            { code: "EX-1", name: "First example", count: 12, state: "Ready" },
            {
              code: "EX-2",
              name: "Second example",
              count: 7,
              state: "Waiting",
            },
          ]}
          columns={[
            {
              id: "name",
              header: "Name",
              sortable: true,
              cell: (row) => row.name,
            },
            {
              id: "code",
              header: "Code",
              cell: (row) => <Mono>{row.code}</Mono>,
            },
            {
              id: "count",
              header: "Count",
              numeric: true,
              cell: (row) => row.count,
            },
            {
              id: "state",
              header: "Status",
              cell: (row) => (
                <Chip tone={row.state === "Ready" ? "ok" : "warn"}>
                  {row.state}
                </Chip>
              ),
            },
            {
              id: "actions",
              header: "Actions",
              hiddenHeader: true,
              cell: (row) => (
                <LinkButton>
                  Edit<span className="sr-only"> {row.name}</span>
                </LinkButton>
              ),
            },
          ]}
        />
        <Pager
          page={{ number: 0, size: 2, totalElements: 5, totalPages: 3 }}
          shown={2}
          noun="examples"
          href={(page) => `/admin/kit?page=${page}`}
        />
      </Card>

      <Part title="Edit conflict">
        <div className="w-full">
          <EditConflict onLoadNewer={() => {}} />
        </div>
      </Part>

      <Card>
        <CardHead title="Details" sub="A label and its value." />
        <DetailList
          rows={[
            ["First", "A value"],
            ["Second", <Mono key="code">EX-1024</Mono>],
          ]}
        />
      </Card>
    </main>
  );
}
