"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useState } from "react";
import { useListMenuCategories } from "@/api/generated/endpoints/menu-category-controller/menu-category-controller";
import type {
  DiningCourseRequest,
  DiningServiceChargeRequest,
} from "@/api/generated/model";
import { Button, IconButton } from "@/components/admin/button";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Check, Field, Input, Select } from "@/components/admin/field";
import { refused, useSave } from "../../menu/menu-dialogs";
import { active, move } from "../../menu/menu-rules";
import {
  courseNameMax,
  coursesMax,
  coursesProblem,
  giveCategory,
  tablesProblem,
} from "./table-rules";
import type { ChangeSetup } from "./use-dining-setup";

/** A course while it is changed. `key` stays while it has no id yet. */
type Course = DiningCourseRequest & { key: string };

/** What most restaurants serve in, for one that set nothing up yet. */
const usual = ["Drinks", "Starters", "Mains"];

/** The courses in the order they are served, and what belongs to each. */
export function CoursesDialog({
  locationId,
  courses: saved,
  change,
  onClose,
}: {
  locationId: string;
  courses: readonly DiningCourseRequest[];
  change: ChangeSetup;
  onClose: () => void;
}) {
  const shared = useListMenuCategories();
  const own = useListMenuCategories({ locationId });
  const categories = active([
    ...(shared.data?.data ?? []),
    ...(own.data?.data ?? []),
  ]);
  const [courses, setCourses] = useState<Course[]>(() =>
    saved.length > 0
      ? saved.map((course) => ({ ...course, key: course.id ?? course.name }))
      : usual.map((name) => ({ key: name, name, categoryIds: [] })),
  );
  const [why, setWhy] = useState<string>();
  const { busy, problem, save } = useSave(onClose, tablesProblem);
  const edit = (next: Course[]) => {
    setCourses(next);
    setWhy(undefined);
  };

  return (
    <ConfirmDialog
      open
      title="Courses"
      action="Save"
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        const found = coursesProblem(courses);
        setWhy(found);
        if (found) return;
        void save(() =>
          change((now) => ({
            ...now,
            courses: courses.map(({ key: _, ...course }) => ({
              ...course,
              name: course.name.trim(),
            })),
          })),
        );
      }}
      fields={
        <div className="-m-1 grid max-h-[55vh] gap-4 overflow-y-auto p-1 pr-2">
          {refused(why ?? problem)}
          <ul aria-label="Courses" className="m-0 grid list-none gap-2 p-0">
            {courses.map((course, index) => (
              <li key={course.key} className="flex items-center gap-2">
                <Input
                  aria-label={`Course ${index + 1}`}
                  value={course.name}
                  maxLength={courseNameMax}
                  autoComplete="off"
                  onChange={(event) =>
                    edit(
                      courses.map((one) =>
                        one === course
                          ? { ...one, name: event.target.value }
                          : one,
                      ),
                    )
                  }
                />
                <IconButton
                  label={`Move ${course.name} up`}
                  disabled={index === 0}
                  onClick={() => edit(move(courses, index, index - 1))}
                >
                  <ArrowUpIcon aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={`Move ${course.name} down`}
                  disabled={index === courses.length - 1}
                  onClick={() => edit(move(courses, index, index + 1))}
                >
                  <ArrowDownIcon aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={`Remove ${course.name}`}
                  onClick={() => edit(courses.filter((one) => one !== course))}
                >
                  <TrashIcon aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          <Button
            className="w-fit"
            disabled={courses.length >= coursesMax}
            onClick={() =>
              edit([
                ...courses,
                { key: crypto.randomUUID(), name: "", categoryIds: [] },
              ])
            }
          >
            <PlusIcon aria-hidden="true" className="size-[18px]" />
            Add course
          </Button>
          {categories.length > 0 ? (
            <div className="grid gap-2">
              <b className="text-[15px]">Categories</b>
              {categories.map(({ id = "", name = "" }) => (
                <label
                  key={id}
                  htmlFor={`course-of-${id}`}
                  className="flex items-center justify-between gap-3 text-[15px]"
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {name}
                  </span>
                  <Select
                    id={`course-of-${id}`}
                    className="w-[170px] flex-none"
                    value={`${courses.findIndex(({ categoryIds }) => categoryIds.includes(id))}`}
                    onChange={(event) => {
                      const at = Number(event.target.value);
                      const next = giveCategory(
                        courses,
                        id,
                        at < 0 ? undefined : at,
                      );
                      edit(
                        courses.map((course, index) => ({
                          ...course,
                          ...next[index],
                        })),
                      );
                    }}
                  >
                    <option value="-1">Right away</option>
                    {courses.map((course, index) => (
                      <option key={course.key} value={index}>
                        {course.name || `Course ${index + 1}`}
                      </option>
                    ))}
                  </Select>
                </label>
              ))}
            </div>
          ) : null}
        </div>
      }
    >
      <p>
        The first course goes to the kitchen with the order. Staff send the
        rest.
      </p>
    </ConfirmDialog>
  );
}

/** What is added for service, and from how many guests by itself. */
export function ChargeDialog({
  charge,
  change,
  onClose,
}: {
  charge: DiningServiceChargeRequest | undefined;
  change: ChangeSetup;
  onClose: () => void;
}) {
  const [percent, setPercent] = useState(
    charge ? `${Number(charge.percent)}` : "18",
  );
  const [guests, setGuests] = useState(
    charge ? `${charge.fromGuests ?? ""}` : "6",
  );
  const [taxed, setTaxed] = useState(charge?.taxed ?? false);
  const [errors, setErrors] = useState<{ percent?: string; guests?: string }>(
    {},
  );
  const { busy, problem, save } = useSave(onClose, tablesProblem);

  function submit() {
    const share = Number(percent);
    const found = {
      percent:
        /^\d{1,2}(\.\d{1,2})?$/.test(percent.trim()) && share > 0 && share <= 50
          ? undefined
          : "Enter a percentage up to 50, such as 18.",
      guests:
        guests.trim() === "" || /^[1-9]\d{0,2}$/.test(guests.trim())
          ? undefined
          : "Enter a whole number, or leave this blank.",
    };
    setErrors(found);
    if (found.percent || found.guests) return;
    void save(() =>
      change((now) => ({
        ...now,
        serviceCharge: {
          percent: percent.trim(),
          taxed,
          ...(guests.trim() ? { fromGuests: Number(guests) } : {}),
        },
      })),
    );
  }

  return (
    <ConfirmDialog
      open
      title="Service charge"
      action="Save"
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={submit}
      fields={
        <>
          {refused(problem)}
          <Field
            label="Percentage"
            hint="Of food and drinks, after discounts"
            error={errors.percent}
          >
            {(props) => (
              <Input
                {...props}
                className="w-[110px]"
                inputMode="decimal"
                value={percent}
                onChange={(event) => setPercent(event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Add automatically for parties of"
            hint="Leave blank to let staff add it."
            error={errors.guests}
          >
            {(props) => (
              <Input
                {...props}
                className="w-[110px]"
                inputMode="numeric"
                value={guests}
                onChange={(event) => setGuests(event.target.value)}
              />
            )}
          </Field>
          <Check
            label="Tax the service charge"
            checked={taxed}
            onChange={(event) => setTaxed(event.target.checked)}
          />
        </>
      }
    >
      <p>
        Many states tax mandatory service charges. Check with your accountant.
      </p>
    </ConfirmDialog>
  );
}
