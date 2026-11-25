'use client';

import React, { useState, useEffect } from 'react';
import {
  User,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  GitFork,
  Globe,
  Briefcase,
  Code,
  DollarSign,
  Sparkles,
} from 'lucide-react';
import { UserProfile, Project } from '@gigpulse/types/index';

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile>({
    skills: [],
    resumeSummary: '',
    projects: [],
    preferredTech: [],
    minBudget: 3000,
    targetCompensation: '$120,000+/yr or $80/hr',
  });

  const [skillInput, setSkillInput] = useState('');
  const [preferredTechInput, setPreferredTechInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Fetch initial profile
  useEffect(() => {
    async function loadProfile() {
      try {
        const res = await fetch('/api/profile');
        if (res.ok) {
          const data = await res.json();
          if (data.profile) {
            setProfile(data.profile);
          }
        }
      } catch (err: unknown) {
        setErrorMsg('Failed to fetch profile');
      } finally {
        setLoading(false);
      }
    }
    loadProfile();
  }, []);

  // Save profile
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      if (res.ok) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to save profile');
      }
    } catch (err: unknown) {
      setErrorMsg('Network error while saving profile');
    } finally {
      setSaving(false);
    }
  };

  // Add / remove skill
  const handleAddSkill = () => {
    if (skillInput.trim() && !profile.skills.includes(skillInput.trim())) {
      setProfile({ ...profile, skills: [...profile.skills, skillInput.trim()] });
      setSkillInput('');
    }
  };

  const handleRemoveSkill = (skill: string) => {
    setProfile({ ...profile, skills: profile.skills.filter((s: string) => s !== skill) });
  };

  // Add / remove preferred tech
  const handleAddPreferredTech = () => {
    if (preferredTechInput.trim() && !profile.preferredTech.includes(preferredTechInput.trim())) {
      setProfile({
        ...profile,
        preferredTech: [...profile.preferredTech, preferredTechInput.trim()],
      });
      setPreferredTechInput('');
    }
  };

  const handleRemovePreferredTech = (tech: string) => {
    setProfile({
      ...profile,
      preferredTech: profile.preferredTech.filter((t: string) => t !== tech),
    });
  };

  // Project handlers
  const handleAddProject = () => {
    const newProj: Project = {
      title: 'New Project',
      description: 'Project description showcasing engineering impact and architecture.',
      url: '',
      github: '',
      techStack: ['TypeScript', 'Next.js'],
    };
    setProfile({ ...profile, projects: [...profile.projects, newProj] });
  };

  const handleUpdateProject = (index: number, updated: Partial<Project>) => {
    const newProjects = [...profile.projects];
    newProjects[index] = { ...newProjects[index], ...updated };
    setProfile({ ...profile, projects: newProjects });
  };

  const handleRemoveProject = (index: number) => {
    setProfile({ ...profile, projects: profile.projects.filter((_: Project, i: number) => i !== index) });
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400 font-mono text-sm">
        Loading profile data...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-8 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-white flex items-center gap-2.5">
            <User className="w-6 h-6 text-blue-500" />
            Candidate Profile & Grounding Editor
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Grounding data used by AI to synthesize tailored cover letters, verify technical fit,
            and answer screening questions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {saveSuccess && (
            <span className="flex items-center gap-1.5 text-xs text-emerald-400 font-mono">
              <CheckCircle2 className="w-4 h-4" />
              Saved successfully!
            </span>
          )}
          {errorMsg && <span className="text-xs text-rose-400">{errorMsg}</span>}
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition shadow-lg shadow-blue-500/20 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </div>

      {/* Resume Summary / Bio */}
      <div className="p-6 rounded-2xl bg-[#0d1321] border border-slate-800 shadow-xl space-y-4">
        <div className="flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-blue-400" />
          <h2 className="text-sm font-bold text-white uppercase tracking-wider">
            Resume Summary & Professional Bio
          </h2>
        </div>
        <textarea
          rows={5}
          value={profile.resumeSummary}
          onChange={(e) => setProfile({ ...profile, resumeSummary: e.target.value })}
          placeholder="Experienced Full-Stack / Systems Engineer with 8+ years building resilient web applications, distributed systems, and real-time APIs..."
          className="w-full px-4 py-3 text-sm bg-slate-900 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-sans leading-relaxed"
        />
      </div>

      {/* Skills & Preferred Tech */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Technical Skills */}
        <div className="p-6 rounded-2xl bg-[#0d1321] border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center gap-2">
            <Code className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Core Technical Skills ({profile.skills.length})
            </h2>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. TypeScript, React, Docker"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSkill();
                }
              }}
              className="flex-1 px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleAddSkill}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition"
            >
              Add
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 min-h-[60px]">
            {profile.skills.map((skill: string) => (
              <span
                key={skill}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-blue-950/60 text-blue-300 border border-blue-900/60"
              >
                <span>{skill}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveSkill(skill)}
                  className="hover:text-rose-400"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Preferred Tech */}
        <div className="p-6 rounded-2xl bg-[#0d1321] border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Preferred Tech Stack ({profile.preferredTech.length})
            </h2>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. Next.js, Node.js, SQLite"
              value={preferredTechInput}
              onChange={(e) => setPreferredTechInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddPreferredTech();
                }
              }}
              className="flex-1 px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleAddPreferredTech}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition"
            >
              Add
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 min-h-[60px]">
            {profile.preferredTech.map((tech: string) => (
              <span
                key={tech}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-purple-950/60 text-purple-300 border border-purple-900/60"
              >
                <span>{tech}</span>
                <button
                  type="button"
                  onClick={() => handleRemovePreferredTech(tech)}
                  className="hover:text-rose-400"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Compensation & Budget Preferences */}
      <div className="p-6 rounded-2xl bg-[#0d1321] border border-slate-800 shadow-xl space-y-4">
        <div className="flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-white uppercase tracking-wider">
            Target Compensation & Rate Thresholds
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">
              Minimum Project Budget ($ USD)
            </label>
            <input
              type="number"
              value={profile.minBudget ?? ''}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  minBudget: e.target.value ? parseInt(e.target.value, 10) : undefined,
                })
              }
              placeholder="3000"
              className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">
              Target Compensation / Rate
            </label>
            <input
              type="text"
              value={profile.targetCompensation ?? ''}
              onChange={(e) => setProfile({ ...profile, targetCompensation: e.target.value })}
              placeholder="$120,000+/yr or $80/hr"
              className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
            />
          </div>
        </div>
      </div>

      {/* Portfolio Projects Section */}
      <div className="p-6 rounded-2xl bg-[#0d1321] border border-slate-800 shadow-xl space-y-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <GitFork className="w-4 h-4 text-blue-400" />
              Portfolio Projects & Repositories ({profile.projects.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Included in proposals to validate proven expertise with links to live projects & open source.
            </p>
          </div>

          <button
            type="button"
            onClick={handleAddProject}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Project</span>
          </button>
        </div>

        <div className="space-y-4">
          {profile.projects.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs font-mono">
              No projects added. Click "Add Project" to add your GitHub repos and showcase works.
            </div>
          ) : (
            profile.projects.map((proj: Project, idx: number) => (
              <div
                key={idx}
                className="p-5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-4 relative group"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-mono text-slate-400 mb-1">
                        Project Title
                      </label>
                      <input
                        type="text"
                        value={proj.title}
                        onChange={(e) => handleUpdateProject(idx, { title: e.target.value })}
                        placeholder="e.g. GigPulse"
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-slate-400 mb-1">
                        Tech Stack (comma separated)
                      </label>
                      <input
                        type="text"
                        value={proj.techStack?.join(', ') || ''}
                        onChange={(e) =>
                          handleUpdateProject(idx, {
                            techStack: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        placeholder="TypeScript, SQLite, React"
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white focus:outline-none focus:border-blue-500 font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveProject(idx)}
                    className="p-1.5 rounded-md hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 transition"
                    title="Delete project"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">
                    Project Description & Impact
                  </label>
                  <textarea
                    rows={2}
                    value={proj.description}
                    onChange={(e) => handleUpdateProject(idx, { description: e.target.value })}
                    placeholder="Autonomous job engine with AI synthesis and 1-click execution..."
                    className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white focus:outline-none focus:border-blue-500 leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1 flex items-center gap-1">
                      <Globe className="w-3 h-3 text-emerald-400" />
                      Live Website / Demo URL
                    </label>
                    <input
                      type="url"
                      value={proj.url || ''}
                      onChange={(e) => handleUpdateProject(idx, { url: e.target.value })}
                      placeholder="https://gigpulse.dev"
                      className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1 flex items-center gap-1">
                      <GitFork className="w-3 h-3 text-purple-400" />
                      Repository URL
                    </label>
                    <input
                      type="url"
                      value={proj.github || ''}
                      onChange={(e) => handleUpdateProject(idx, { github: e.target.value })}
                      placeholder="https://github.com/developer/gigpulse"
                      className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </form>
  );
}
