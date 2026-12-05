import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import ChannelPostCard from "./ChannelPostCard";
import Reaction from "./Reaction";
import { ToastProvider } from "./ToastProvider";

vi.mock("react-redux", async () => {
  const actual = await vi.importActual("react-redux");
  return {
    ...actual,
    useSelector: (selector) =>
      selector({
        auth: {
          user: { _id: "user-1" },
        },
      }),
  };
});

function renderWithToast(ui) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

describe("Reaction", () => {
  it("supports keyboard selection with real button options", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    renderWithToast(<Reaction onSelect={onSelect} />);

    const trigger = screen.getByRole("button", { name: /[+➕]/ });
    await user.click(trigger);

    const listbox = screen.getByRole("listbox", { name: /select reaction/i });
    listbox.focus();
    await user.keyboard("{ArrowRight}{Enter}");

    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe("ChannelPostCard", () => {
  const basePost = {
    _id: "post-1",
    text: "hello world",
    viewedBy: [],
    reactions: [],
    comments: [
      {
        _id: "comment-1",
        text: "existing comment",
        authorId: "user-2",
        replies: [{ _id: "reply-1", text: "existing reply" }],
      },
    ],
  };

  it("calls onReact with post and emoji selection", async () => {
    const user = userEvent.setup();
    const onReact = vi.fn().mockResolvedValue({});

    renderWithToast(
      <ChannelPostCard post={basePost} channel={{}} onReact={onReact} />,
    );

    await user.click(screen.getByTitle("React"));
    const thumbsUpButtons = screen.getAllByLabelText("React with 👍");
    await user.click(thumbsUpButtons[thumbsUpButtons.length - 1]);

    await waitFor(() => {
      expect(onReact).toHaveBeenCalledWith(
        expect.objectContaining({ _id: "post-1" }),
        "👍",
      );
    });
  });

  it("opens the discussion and counts top-level comments, not replies", async () => {
    const user = userEvent.setup();
    const onOpenDiscussion = vi.fn();

    renderWithToast(
      <ChannelPostCard
        post={basePost}
        channel={{}}
        onOpenDiscussion={onOpenDiscussion}
      />,
    );

    const discussionButton = screen.getByRole("button", {
      name: "Open discussion, 1 comment",
    });
    await user.click(discussionButton);

    expect(onOpenDiscussion).toHaveBeenCalledWith(
      expect.objectContaining({ _id: "post-1" }),
    );
    expect(screen.queryByText("existing comment")).not.toBeInTheDocument();
  });
});
