import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { createChannel, listChannel } from "../../Redux/channelRedux/channelThunk";
import {
  selectChannelError,
  selectCreateStatus,
} from "../../Redux/channelRedux/channelSelector";
import AppModal from "../AppModal";

const NewChannelForm = ({ onClose }) => {
  const [formValues, setFormValues] = useState({
    name: "",
    userName: "",
    description: "",
  });
  const [formError, setFormError] = useState("");
  const [fileName, setFileName] = useState("No cover selected");
  const [mediaFile, setMediaFile] = useState(null);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const createStatus = useSelector(selectCreateStatus);
  const createError = useSelector(selectChannelError);

  const closeForm = () => {
    if (onClose) onClose();
    else navigate("/home");
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormValues((previous) => ({ ...previous, [name]: value }));
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    setFileName(file ? file.name : "No cover selected");
    setMediaFile(file || null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!formValues.name.trim())
      return setFormError("Channel name is required");
    if (!formValues.userName.trim())
      return setFormError("Username is required");

    const formData = new FormData();
    formData.append("name", formValues.name.trim());
    formData.append("userName", formValues.userName.trim());
    formData.append("description", formValues.description.trim());
    if (mediaFile) formData.append("media", mediaFile);

    const result = await dispatch(createChannel(formData));
    if (createChannel.fulfilled.match(result)) {
      await dispatch(listChannel({ limit: 20, force: true }));
      closeForm();
      return;
    }
    setFormError(
      result.payload?.err ||
        result.payload?.message ||
        "Failed to create channel",
    );
  };

  const isLoading = createStatus === "loading";

  return (
    <AppModal
      title="Create a channel"
      description="Share updates with the people who follow your channel."
      onClose={closeForm}
    >
      <form className="grid gap-4" onSubmit={handleSubmit}>
        <label className="grid gap-1.5 text-sm font-medium text-[#355f35]">
          Channel name
          <input
            type="text"
            name="name"
            value={formValues.name}
            onChange={handleChange}
            placeholder="e.g. WorldGram Updates"
            autoComplete="organization"
            required
            className="rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2.5 text-sm text-[rgba(23,3,3,0.87)] outline-none transition focus:border-[#4a7f4a] focus:ring-0 focus-visible:outline-none"
          />
        </label>

        <label className="grid gap-1.5 text-sm font-medium text-[#355f35]">
          Channel username
          <input
            type="text"
            name="userName"
            value={formValues.userName}
            onChange={handleChange}
            placeholder="Choose a unique username"
            autoComplete="username"
            required
            className="rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2.5 text-sm text-[rgba(23,3,3,0.87)] outline-none transition focus:border-[#4a7f4a] focus:ring-0 focus-visible:outline-none"
          />
        </label>

        <label htmlFor="channel-cover-input" className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[#4a7f4a]/40 bg-white/80 p-3 transition hover:bg-[#eef7e6]">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#eaf4e2] text-[#4a7f4a]">
            <span className="text-lg font-semibold">＋</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-[#4a7f4a]">
              Channel cover
            </span>
            <span className="mt-1 block truncate text-sm text-[var(--text-muted)]">
              {fileName}
            </span>
          </span>
          <span className="rounded-lg border border-[#6fa63a]/35 bg-white px-3 py-1.5 text-xs font-semibold text-[#2f5b2f]">
            Choose
          </span>
        </label>
        <input
          id="channel-cover-input"
          type="file"
          name="media"
          accept="image/*"
          aria-label="Choose channel cover image"
          className="sr-only border-none"
          onChange={handleFileChange}
        />

        <label className="grid gap-1.5 text-sm font-medium text-[#355f35]">
          Description <span className="font-normal text-[var(--text-muted)]">(optional)</span>
          <textarea
            name="description"
            value={formValues.description}
            onChange={handleChange}
            rows={3}
            placeholder="What will you share in this channel?"
            className="resize-y rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2.5 text-sm text-[rgba(23,3,3,0.87)] outline-none transition focus:border-[#4a7f4a] focus:ring-0 focus-visible:outline-none"
          />
        </label>

        {(formError || createError) && (
          <p className="text-sm text-red-600" role="alert">
            {formError || createError}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={closeForm}
            className="rounded-xl border border-[#6fa63a]/30 bg-white px-4 py-2.5 text-sm font-semibold text-[#355f35] hover:bg-[#f3f9ee]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="rounded-xl bg-[#4a7f4a] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3f6e3f] disabled:opacity-60"
          >
            {isLoading ? "Creating channel..." : "Create channel"}
          </button>
        </div>
      </form>
    </AppModal>
  );
};

export default NewChannelForm;
